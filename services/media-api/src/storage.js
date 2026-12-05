import { createReadStream } from "node:fs";
import { Upload } from "tus-js-client";

const tusChunkBytes = 6 * 1024 * 1024;

export function uploadToDraftStorage({
  accessKey,
  bucket,
  contentType,
  endpoint,
  filePath,
  onUploadUrl,
  objectPath,
  sizeBytes,
}) {
  return new Promise((resolve, reject) => {
    let upload;
    let uploadUrl;
    upload = new Upload(createReadStream(filePath), {
      endpoint,
      uploadSize: sizeBytes,
      chunkSize: tusChunkBytes,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      headers: {
        Authorization: `Bearer ${accessKey}`,
        apikey: accessKey,
        "x-upsert": "false",
      },
      metadata: {
        bucketName: bucket,
        objectName: objectPath,
        contentType,
        cacheControl: "3600",
      },
      onUploadUrlAvailable: () => {
        uploadUrl = upload.url;
      },
      onBeforeRequest: async (request) => {
        if (uploadUrl && request.getMethod() === "PATCH" && onUploadUrl) {
          await onUploadUrl(uploadUrl);
          onUploadUrl = undefined;
        }
      },
      onError: async (error) => {
        error.uploadUrl = uploadUrl;
        if (uploadUrl) {
          try {
            await cancelTusUpload({ accessKey, uploadUrl });
          } catch (cleanupError) {
            error.cleanupPending = true;
            error.cleanupErrorCode = cleanupError.code || "tus_cleanup_failed";
          }
        }
        reject(error);
      },
      onSuccess: () => resolve(upload.url),
    });
    upload.start();
  });
}

export async function cancelTusUpload({ accessKey, uploadUrl }) {
  if (!uploadUrl) return;
  const response = await fetch(uploadUrl, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessKey}`,
      apikey: accessKey,
      "Tus-Resumable": "1.0.0",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw Object.assign(new Error("The incomplete resumable upload could not be removed."), {
      code: "tus_cleanup_failed",
    });
  }
}

export async function objectExists({
  adminClient,
  bucket,
  objectPath,
  sizeBytes,
}) {
  const separator = objectPath.lastIndexOf("/");
  const directory = separator >= 0 ? objectPath.slice(0, separator) : "";
  const filename = objectPath.slice(separator + 1);
  const { data, error } = await adminClient.storage
    .from(bucket)
    .list(directory, { limit: 100, search: filename });

  if (error) throw error;
  const object = (data || []).find((entry) => entry.name === filename);
  if (!object) return false;
  return Number(object.metadata?.size) === sizeBytes;
}
