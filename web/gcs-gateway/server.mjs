import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

import { Storage } from "@google-cloud/storage";

export const MAX_OBJECT_BYTES = 32 * 1024 * 1024;

const OBJECT_KEY_PATTERN =
  /^editorial\/[A-Za-z0-9._-]+\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9._/-]+$/u;
const CONTENT_TYPE_PATTERN =
  /^(?:application\/(?:json|pdf|octet-stream)|text\/(?:html|plain|markdown)|image\/(?:avif|gif|jpeg|png|webp)|audio\/(?:mpeg|mp4|ogg|wav))$/u;
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/u;

class GatewayHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "GatewayHttpError";
    this.status = status;
  }
}

function requiredBucketName(value) {
  const bucket = value?.trim() ?? "";
  if (
    bucket.length < 3 ||
    bucket.length > 222 ||
    !BUCKET_PATTERN.test(bucket) ||
    bucket.includes("..")
  ) {
    throw new Error("GCS_BUCKET_NAME must be a valid Cloud Storage bucket.");
  }
  return bucket;
}

function requiredSharedSecret(value) {
  const secret = value?.trim() ?? "";
  if (secret.length < 32 || secret.length > 512) {
    throw new Error("GCS_GATEWAY_SECRET must contain 32 to 512 characters.");
  }
  return secret;
}

function authorized(request, sharedSecret) {
  const authorization = request.headers.authorization ?? "";
  const suppliedValue =
    request.headers["x-ielts-gcs-gateway-key"] ??
    (authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : "");
  if (typeof suppliedValue !== "string") return false;
  const supplied = Buffer.from(suppliedValue, "utf8");
  const expected = Buffer.from(sharedSecret, "utf8");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function objectKeyFromRequest(request) {
  const url = new URL(request.url ?? "/", "http://gateway.internal");
  if (url.search.length > 0 || url.hash.length > 0) {
    throw new GatewayHttpError(400, "Invalid object path.");
  }
  const prefix = "/objects/";
  if (!url.pathname.startsWith(prefix)) {
    throw new GatewayHttpError(404, "Not found.");
  }
  const encoded = url.pathname.slice(prefix.length);
  if (encoded.length === 0 || /%(?:2f|5c|00)/iu.test(encoded)) {
    throw new GatewayHttpError(400, "Invalid object path.");
  }

  let objectKey;
  try {
    objectKey = encoded
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .join("/");
  } catch {
    throw new GatewayHttpError(400, "Invalid object path.");
  }
  if (
    objectKey.length === 0 ||
    objectKey.length > 1_024 ||
    !objectKey.startsWith("editorial/") ||
    !OBJECT_KEY_PATTERN.test(objectKey) ||
    objectKey.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new GatewayHttpError(400, "Invalid object path.");
  }
  return objectKey;
}

function contentTypeFromRequest(request) {
  const contentType = (request.headers["content-type"] ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (!CONTENT_TYPE_PATTERN.test(contentType)) {
    throw new GatewayHttpError(415, "Unsupported media type.");
  }
  return contentType;
}

function safeStoredContentType(value) {
  const contentType = String(value ?? "").split(";", 1)[0].trim().toLowerCase();
  if (!CONTENT_TYPE_PATTERN.test(contentType)) {
    throw new GatewayHttpError(502, "Stored object metadata is invalid.");
  }
  return contentType;
}

function declaredRequestLength(request) {
  const value = request.headers["content-length"];
  if (value === undefined) return null;
  if (!/^\d+$/u.test(value)) {
    throw new GatewayHttpError(400, "Invalid content length.");
  }
  const length = Number(value);
  if (!Number.isSafeInteger(length) || length < 0) {
    throw new GatewayHttpError(400, "Invalid content length.");
  }
  return length;
}

async function readBoundedBody(request, maxObjectBytes) {
  const declaredLength = declaredRequestLength(request);
  if (declaredLength !== null && declaredLength > maxObjectBytes) {
    request.resume();
    throw new GatewayHttpError(413, "Object exceeds the gateway limit.");
  }

  const chunks = [];
  let byteLength = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    byteLength += bytes.byteLength;
    if (byteLength > maxObjectBytes) {
      request.resume();
      throw new GatewayHttpError(413, "Object exceeds the gateway limit.");
    }
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, byteLength);
}

function cloudErrorStatus(error, notFoundStatus = 502) {
  const code = Number(error?.code ?? error?.statusCode);
  if (code === 404) return notFoundStatus;
  if (code === 408 || code === 429 || code >= 500) return 503;
  return 502;
}

function send(response, status, message = "") {
  response.statusCode = status;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (message.length === 0) {
    response.end();
    return;
  }
  const body = Buffer.from(`${message}\n`, "utf8");
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.setHeader("Content-Length", String(body.byteLength));
  response.end(body);
}

async function putObject(request, response, file, maxObjectBytes) {
  const contentType = contentTypeFromRequest(request);
  const body = await readBoundedBody(request, maxObjectBytes);
  try {
    await file.save(body, {
      resumable: false,
      validation: "crc32c",
      metadata: {
        cacheControl: "no-store",
        contentType,
      },
    });
  } catch (error) {
    throw new GatewayHttpError(cloudErrorStatus(error), "Storage write failed.");
  }
  send(response, 204);
}

async function getObject(response, file, maxObjectBytes) {
  let metadata;
  try {
    [metadata] = await file.getMetadata();
  } catch (error) {
    throw new GatewayHttpError(
      cloudErrorStatus(error, 404),
      Number(error?.code ?? error?.statusCode) === 404
        ? "Not found."
        : "Storage read failed.",
    );
  }

  const byteLength = Number(metadata.size);
  if (
    !Number.isSafeInteger(byteLength) ||
    byteLength < 0 ||
    byteLength > maxObjectBytes
  ) {
    throw new GatewayHttpError(502, "Stored object size is invalid.");
  }
  const contentType = safeStoredContentType(metadata.contentType);
  response.statusCode = 200;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", contentType);
  response.setHeader("Content-Length", String(byteLength));
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (typeof metadata.etag === "string" && metadata.etag.length <= 256) {
    response.setHeader("ETag", metadata.etag);
  }
  try {
    await pipeline(file.createReadStream(), response);
  } catch (error) {
    if (!response.headersSent) {
      throw new GatewayHttpError(cloudErrorStatus(error), "Storage read failed.");
    }
    response.destroy();
  }
}

async function deleteObject(response, file) {
  try {
    await file.delete({ ignoreNotFound: true });
  } catch (error) {
    throw new GatewayHttpError(cloudErrorStatus(error), "Storage delete failed.");
  }
  send(response, 204);
}

export function createGatewayHandler({
  bucket,
  sharedSecret,
  maxObjectBytes = MAX_OBJECT_BYTES,
}) {
  const secret = requiredSharedSecret(sharedSecret);
  if (
    !Number.isSafeInteger(maxObjectBytes) ||
    maxObjectBytes < 1 ||
    maxObjectBytes > MAX_OBJECT_BYTES
  ) {
    throw new Error(`maxObjectBytes must be between 1 and ${MAX_OBJECT_BYTES}.`);
  }
  if (bucket === null || typeof bucket?.file !== "function") {
    throw new Error("A Cloud Storage bucket client is required.");
  }

  return async function gatewayHandler(request, response) {
    try {
      const url = new URL(request.url ?? "/", "http://gateway.internal");
      if (request.method === "GET" && url.pathname === "/healthz") {
        send(response, 200, "ok");
        return;
      }
      if (!authorized(request, secret)) {
        send(response, 401, "Unauthorized.");
        return;
      }
      const objectKey = objectKeyFromRequest(request);
      const file = bucket.file(objectKey);
      switch (request.method) {
        case "PUT":
          await putObject(request, response, file, maxObjectBytes);
          return;
        case "GET":
          await getObject(response, file, maxObjectBytes);
          return;
        case "DELETE":
          await deleteObject(response, file);
          return;
        default:
          response.setHeader("Allow", "PUT, GET, DELETE");
          send(response, 405, "Method not allowed.");
      }
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (error instanceof GatewayHttpError) {
        send(response, error.status, error.message);
        return;
      }
      send(response, 500, "Gateway failure.");
    }
  };
}

export function createProductionServer(env = process.env) {
  const bucketName = requiredBucketName(env.GCS_BUCKET_NAME);
  const sharedSecret = requiredSharedSecret(env.GCS_GATEWAY_SECRET);
  const storage = new Storage();
  return createServer(
    createGatewayHandler({ bucket: storage.bucket(bucketName), sharedSecret }),
  );
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const port = Number(process.env.PORT ?? "8080");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be a valid TCP port.");
  }
  createProductionServer().listen(port, "0.0.0.0");
}
