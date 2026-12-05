import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileTypeFromBuffer } from "file-type";
import { parseFile } from "music-metadata";
import sharp from "sharp";

const sniffLimitBytes = 64 * 1024;
const imageFormatByMime = new Map([
  ["image/jpeg", { extension: "jpg", format: "jpeg" }],
  ["image/png", { extension: "png", format: "png" }],
  ["image/webp", { extension: "webp", format: "webp" }],
  ["image/avif", { extension: "avif", format: "avif" }],
]);
const audioExtensionByMime = new Map([
  ["audio/mpeg", "mp3"],
  ["audio/mp4", "m4a"],
  ["audio/aac", "aac"],
  ["audio/ogg", "ogg"],
  ["audio/wav", "wav"],
]);

function uploadError(message, statusCode, code) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function detectFormat(prefix) {
  const detected = await fileTypeFromBuffer(prefix);
  if (!detected) return null;

  if (imageFormatByMime.has(detected.mime)) {
    return {
      kind: "image",
      mimeType: detected.mime,
      extension: imageFormatByMime.get(detected.mime).extension,
    };
  }

  if (audioExtensionByMime.has(detected.mime)) {
    return {
      kind: "audio",
      mimeType: detected.mime,
      extension: audioExtensionByMime.get(detected.mime),
    };
  }

  throw uploadError("This file format is not allowed.", 415, "unsupported_format");
}

class InspectingTransform extends Transform {
  constructor({ expectedKind, imageMaxBytes, audioMaxBytes }) {
    super();
    this.expectedKind = expectedKind;
    this.imageMaxBytes = imageMaxBytes;
    this.audioMaxBytes = audioMaxBytes;
    this.prefixChunks = [];
    this.prefixBytes = 0;
    this.nextProbeBytes = 4096;
    this.totalBytes = 0;
    this.hash = createHash("sha256");
    this.detected = null;
    this.digest = null;
  }

  _transform(chunk, encoding, callback) {
    this.totalBytes += chunk.length;
    this.inspectChunk(chunk)
      .then((output) => callback(null, output || undefined))
      .catch(callback);
  }

  async inspectChunk(chunk) {
    if (!this.detected) {
      const prefixLength = Math.min(
        chunk.length,
        sniffLimitBytes - this.prefixBytes,
      );
      const prefixChunk = chunk.subarray(0, prefixLength);
      const remainingChunk = chunk.subarray(prefixLength);
      this.prefixChunks.push(prefixChunk);
      this.prefixBytes += prefixChunk.length;
      if (
        this.prefixBytes < this.nextProbeBytes &&
        this.prefixBytes < sniffLimitBytes
      ) {
        return null;
      }

      const prefix = Buffer.concat(this.prefixChunks, this.prefixBytes);
      this.detected = await detectFormat(prefix);

      if (!this.detected && this.prefixBytes >= sniffLimitBytes) {
        throw uploadError(
          "The file signature is missing or unsupported.",
          415,
          "signature_not_recognized",
        );
      }

      if (!this.detected) {
        this.nextProbeBytes = Math.min(
          this.nextProbeBytes * 2,
          sniffLimitBytes,
        );
        return null;
      }
      if (this.detected.kind !== this.expectedKind) {
        throw uploadError(
          "The file contents do not match the selected media type.",
          415,
          "media_kind_mismatch",
        );
      }
      this.assertWithinLimit();
      this.hash.update(prefix);
      if (remainingChunk.length > 0) {
        this.assertWithinLimit();
        this.hash.update(remainingChunk);
      }
      this.prefixChunks = [];
      this.prefixBytes = 0;
      return remainingChunk.length > 0
        ? Buffer.concat([prefix, remainingChunk])
        : prefix;
    }

    this.assertWithinLimit();
    this.hash.update(chunk);
    return chunk;
  }

  assertWithinLimit() {
    const limit =
      this.detected.kind === "image" ? this.imageMaxBytes : this.audioMaxBytes;
    if (this.totalBytes > limit) {
      throw uploadError(
        `The ${this.detected.kind} exceeds its ${limit}-byte limit.`,
        413,
        "file_too_large",
      );
    }
  }

  async _flush(callback) {
    let pendingOutput;
    if (!this.detected) {
      try {
        pendingOutput = Buffer.concat(this.prefixChunks, this.prefixBytes);
        this.detected = await detectFormat(pendingOutput);
      } catch (error) {
        callback(error);
        return;
      }
    }
    if (!this.detected) {
      callback(
        uploadError(
          "The file is empty or its signature is unsupported.",
          415,
          "signature_not_recognized",
        ),
      );
      return;
    }

    if (this.detected.kind !== this.expectedKind) {
      callback(
        uploadError(
          "The file contents do not match the selected media type.",
          415,
          "media_kind_mismatch",
        ),
      );
      return;
    }

    try {
      this.assertWithinLimit();
    } catch (error) {
      callback(error);
      return;
    }

    if (pendingOutput?.length) this.hash.update(pendingOutput);
    this.digest = this.hash.digest("hex");
    callback(null, pendingOutput);
  }
}

export async function receiveUpload({
  readable,
  expectedKind,
  tempRoot = tmpdir(),
  imageMaxBytes,
  audioMaxBytes,
}) {
  if (!["image", "audio"].includes(expectedKind)) {
    throw uploadError("Media kind must be image or audio.", 400, "invalid_media_kind");
  }

  const directory = await mkdtemp(join(tempRoot, "blacq-media-"));
  const sourcePath = join(directory, "incoming.bin");
  const inspector = new InspectingTransform({
    expectedKind,
    imageMaxBytes,
    audioMaxBytes,
  });

  try {
    await pipeline(
      readable,
      inspector,
      createWriteStream(sourcePath, { flags: "wx", mode: 0o600 }),
    );
    return {
      directory,
      detected: inspector.detected,
      sha256: inspector.digest,
      sizeBytes: inspector.totalBytes,
      sourcePath,
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

export async function validateStagedMedia({
  sourcePath,
  detected,
  imageMaxBytes,
  audioMaxBytes,
}) {
  const sourceSize = (await stat(sourcePath)).size;
  const maxBytes = detected.kind === "image" ? imageMaxBytes : audioMaxBytes;
  if (sourceSize < 1 || sourceSize > maxBytes) {
    throw uploadError("The file is outside the permitted size range.", 413, "file_too_large");
  }

  if (detected.kind === "audio") {
    let metadata;
    try {
      metadata = await parseFile(sourcePath, {
        duration: false,
        skipCovers: true,
      });
    } catch {
      throw uploadError("The audio container is invalid.", 415, "invalid_audio_container");
    }

    if (!metadata.format.container) {
      throw uploadError("The audio container could not be validated.", 415, "invalid_audio_container");
    }

    return {
      mimeType: detected.mimeType,
      extension: detected.extension,
      path: sourcePath,
      sizeBytes: sourceSize,
    };
  }

  const format = imageFormatByMime.get(detected.mimeType);
  if (!format) {
    throw uploadError("This image format is not allowed.", 415, "unsupported_image_format");
  }

  const outputPath = join(dirname(sourcePath), `validated.${format.extension}`);

  try {
    await sharp(sourcePath, {
      failOn: "error",
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .toFormat(format.format)
      .toFile(outputPath);
  } catch {
    throw uploadError("The image could not be decoded safely.", 415, "invalid_image");
  }

  const outputSize = (await stat(outputPath)).size;
  if (outputSize < 1 || outputSize > imageMaxBytes) {
    throw uploadError(
      "The validated image exceeds the 10 MiB storage limit.",
      413,
      "normalized_image_too_large",
    );
  }

  return {
    mimeType: detected.mimeType,
    extension: detected.extension,
    path: outputPath,
    sizeBytes: outputSize,
  };
}

export async function sha256File(filePath) {
  const hash = createHash("sha256");
  const stream = createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

export async function cleanStaleTempDirectories({
  tempRoot,
  staleAfterMs,
  now = Date.now(),
}) {
  const entries = await readdir(tempRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("blacq-media-")) continue;
    const directory = join(tempRoot, entry.name);
    const details = await stat(directory);
    if (now - details.mtimeMs >= staleAfterMs) {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
