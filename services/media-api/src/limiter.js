export class RequestLimiter {
  constructor({ limit, windowMs, maxConcurrent }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxConcurrent = maxConcurrent;
    this.requests = new Map();
    this.activeUploads = new Map();
    this.activeUploadCount = 0;
  }

  consumeRequest(userId, now = Date.now()) {
    const current = this.requests.get(userId);
    if (!current || current.startedAt + this.windowMs <= now) {
      this.requests.set(userId, { startedAt: now, count: 1 });
      return true;
    }

    if (current.count >= this.limit) return false;
    current.count += 1;
    return true;
  }

  beginUpload(userId) {
    if (this.activeUploadCount >= this.maxConcurrent) return false;
    this.activeUploads.set(userId, (this.activeUploads.get(userId) || 0) + 1);
    this.activeUploadCount += 1;
    return true;
  }

  endUpload(userId) {
    const active = this.activeUploads.get(userId) || 0;
    if (active === 0) return;
    if (active <= 1) {
      this.activeUploads.delete(userId);
    } else {
      this.activeUploads.set(userId, active - 1);
    }
    this.activeUploadCount -= 1;
  }
}
