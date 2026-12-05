import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import sharp from "sharp";
import {
  cleanStaleTempDirectories,
  receiveUpload,
  validateStagedMedia,
} from "./mediaValidation.js";

async function createTempRoot() {
  return mkdtemp(join(tmpdir(), "blacq-media-test-"));
}

test("accepts a valid image at its configured byte limit and normalizes it", async () => {
  const tempRoot = await createTempRoot();
  let received;

  try {
    const png = await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 12, g: 34, b: 56 },
      },
    })
      .png()
      .toBuffer();

    received = await receiveUpload({
      readable: Readable.from([png]),
      expectedKind: "image",
      tempRoot,
      imageMaxBytes: png.length,
      audioMaxBytes: 100,
    });

    test("checks audio signatures and enforces the audio byte limit", async () => {
      const tempRoot = await createTempRoot();
      const wavHeader = Buffer.from("RIFF0000WAVEfmt ");

      try {
        const received = await receiveUpload({
          readable: Readable.from([wavHeader]),
          expectedKind: "audio",
          tempRoot,
          imageMaxBytes: 1024,
          audioMaxBytes: wavHeader.length,
        });
        assert.equal(received.detected.mimeType, "audio/wav");
        assert.equal(received.sizeBytes, wavHeader.length);

        await assert.rejects(
          receiveUpload({
            readable: Readable.from([Buffer.concat([wavHeader, Buffer.from([0])])]),
            expectedKind: "audio",
            tempRoot,
            imageMaxBytes: 1024,
            audioMaxBytes: wavHeader.length,
          }),
          { code: "file_too_large" },
        );
        assert.equal((await readdir(tempRoot)).length, 1);
      } finally {
        await rm(tempRoot, { recursive: true, force: true });
      }
    });

    const staged = await validateStagedMedia({
      sourcePath: received.sourcePath,
      detected: received.detected,
      imageMaxBytes: png.length,
      audioMaxBytes: 100,
    });

    assert.equal(received.sizeBytes, png.length);
    assert.equal(received.detected.mimeType, "image/png");
    assert.equal(staged.mimeType, "image/png");
    assert.ok(staged.sizeBytes > 0);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("rejects content whose signature does not match the selected media kind", async () => {
  const tempRoot = await createTempRoot();

  try {
    const png = await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();

    await assert.rejects(
      receiveUpload({
        readable: Readable.from([png]),
        expectedKind: "audio",
        tempRoot,
        imageMaxBytes: 1024,
        audioMaxBytes: 1024,
      }),
      { code: "media_kind_mismatch" },
    );
    assert.deepEqual(await readdir(tempRoot), []);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("rejects an oversized image and removes its temporary directory", async () => {
  const tempRoot = await createTempRoot();

  try {
    const png = await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();

    await assert.rejects(
      receiveUpload({
        readable: Readable.from([Buffer.concat([png, Buffer.from([0])])]),
        expectedKind: "image",
        tempRoot,
        imageMaxBytes: png.length,
        audioMaxBytes: 1024,
      }),
      { code: "file_too_large" },
    );
    assert.deepEqual(await readdir(tempRoot), []);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("removes staged files after an interrupted request stream", async () => {
  const tempRoot = await createTempRoot();
  const readable = new Readable({
    read() {
      this.push(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      this.destroy(new Error("simulated interrupted upload"));
    },
  });

  test("startup cleanup removes only expired service temp directories", async () => {
    const tempRoot = await createTempRoot();
    const staleDirectory = join(tempRoot, "blacq-media-stale");
    const recentDirectory = join(tempRoot, "blacq-media-recent");
    const unrelatedDirectory = join(tempRoot, "other-service-temp");
    const oldDate = new Date(Date.now() - 7 * 60 * 60 * 1000);

    try {
      await Promise.all([
        mkdir(staleDirectory),
        mkdir(recentDirectory),
        mkdir(unrelatedDirectory),
      ]);
      await utimes(staleDirectory, oldDate, oldDate);
      await cleanStaleTempDirectories({
        tempRoot,
        staleAfterMs: 6 * 60 * 60 * 1000,
      });

      assert.deepEqual((await readdir(tempRoot)).sort(), [
        "blacq-media-recent",
        "other-service-temp",
      ]);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  try {
    await assert.rejects(
      receiveUpload({
        readable,
        expectedKind: "image",
        tempRoot,
        imageMaxBytes: 1024,
        audioMaxBytes: 1024,
      }),
      /simulated interrupted upload/,
    );
    assert.deepEqual(await readdir(tempRoot), []);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
