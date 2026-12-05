import test from "node:test";
import assert from "node:assert/strict";
import { RequestLimiter } from "./limiter.js";

test("RequestLimiter enforces per-user rate and global concurrency limits", () => {
  const limiter = new RequestLimiter({
    limit: 1,
    windowMs: 1000,
    maxConcurrent: 1,
  });

  assert.equal(limiter.consumeRequest("admin-1", 100), true);
  assert.equal(limiter.consumeRequest("admin-1", 101), false);
  assert.equal(limiter.consumeRequest("admin-1", 1100), true);
  assert.equal(limiter.beginUpload("admin-1"), true);
  assert.equal(limiter.beginUpload("admin-1"), false);
  assert.equal(limiter.beginUpload("admin-2"), false);
  limiter.endUpload("admin-1");
  assert.equal(limiter.beginUpload("admin-2"), true);
});
