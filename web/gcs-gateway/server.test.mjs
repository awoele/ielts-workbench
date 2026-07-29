import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { afterEach, test } from "node:test";

import { createGatewayHandler } from "./server.mjs";

const sharedSecret = "gateway-test-secret-with-at-least-32-characters";
const servers = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        ),
    ),
  );
});

function fakeBucket() {
  const objects = new Map();
  const calls = [];
  return {
    calls,
    file(objectKey) {
      return {
        async save(body, options) {
          calls.push(["save", objectKey, options]);
          objects.set(objectKey, {
            body: Buffer.from(body),
            contentType: options.metadata.contentType,
            etag: '"fixture-etag"',
          });
        },
        async getMetadata() {
          calls.push(["metadata", objectKey]);
          const value = objects.get(objectKey);
          if (value === undefined) throw Object.assign(new Error("missing"), { code: 404 });
          return [
            {
              size: String(value.body.byteLength),
              contentType: value.contentType,
              etag: value.etag,
            },
          ];
        },
        createReadStream() {
          calls.push(["read", objectKey]);
          const value = objects.get(objectKey);
          return value === undefined
            ? Readable.from([])
            : Readable.from([value.body]);
        },
        async delete() {
          calls.push(["delete", objectKey]);
          objects.delete(objectKey);
        },
      };
    },
  };
}

async function startGateway(bucket, maxObjectBytes = 1_024) {
  const server = createServer(
    createGatewayHandler({ bucket, sharedSecret, maxObjectBytes }),
  );
  servers.push(server);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.notEqual(address, null);
  assert.equal(typeof address, "object");
  return `http://127.0.0.1:${address.port}`;
}

function gatewayHeaders(contentType) {
  return {
    "X-Ielts-Gcs-Gateway-Key": sharedSecret,
    ...(contentType === undefined ? {} : { "Content-Type": contentType }),
  };
}

test("stores, streams, and deletes only owner-scoped editorial objects", async () => {
  const bucket = fakeBucket();
  const baseUrl = await startGateway(bucket);
  const objectPath = "/objects/editorial/primary/quiet-cities/reader.v1.json";

  const putResponse = await fetch(`${baseUrl}${objectPath}`, {
    method: "PUT",
    headers: gatewayHeaders("application/json"),
    body: '{"schema_version":"editorial-reader.v1"}',
  });
  assert.equal(putResponse.status, 204);

  const getResponse = await fetch(`${baseUrl}${objectPath}`, {
    headers: gatewayHeaders(),
  });
  assert.equal(getResponse.status, 200);
  assert.equal(getResponse.headers.get("content-type"), "application/json");
  assert.equal(getResponse.headers.get("cache-control"), "no-store");
  assert.equal(await getResponse.text(), '{"schema_version":"editorial-reader.v1"}');

  const deleteResponse = await fetch(`${baseUrl}${objectPath}`, {
    method: "DELETE",
    headers: gatewayHeaders(),
  });
  assert.equal(deleteResponse.status, 204);
  assert.deepEqual(
    bucket.calls.map(([operation]) => operation),
    ["save", "metadata", "read", "delete"],
  );
});

test("requires the shared request secret before resolving object paths", async () => {
  const bucket = fakeBucket();
  const baseUrl = await startGateway(bucket);

  const missing = await fetch(
    `${baseUrl}/objects/editorial/primary/quiet-cities/reader.v1.json`,
  );
  const wrong = await fetch(
    `${baseUrl}/objects/editorial/primary/quiet-cities/reader.v1.json`,
    { headers: { "X-Ielts-Gcs-Gateway-Key": "wrong" } },
  );

  assert.equal(missing.status, 401);
  assert.equal(wrong.status, 401);
  assert.equal(bucket.calls.length, 0);
});

test("rejects traversal, unsupported media, methods, and oversized bodies", async () => {
  const bucket = fakeBucket();
  const baseUrl = await startGateway(bucket, 8);
  const validPath = "/objects/editorial/primary/quiet-cities/reader.v1.json";

  const traversal = await fetch(
    `${baseUrl}/objects/private/primary/quiet-cities/reader.v1.json`,
    { headers: gatewayHeaders() },
  );
  const media = await fetch(`${baseUrl}${validPath}`, {
    method: "PUT",
    headers: gatewayHeaders("application/x-httpd-php"),
    body: "test",
  });
  const method = await fetch(`${baseUrl}${validPath}`, {
    method: "POST",
    headers: gatewayHeaders(),
  });
  const oversized = await fetch(`${baseUrl}${validPath}`, {
    method: "PUT",
    headers: gatewayHeaders("application/json"),
    body: "123456789",
  });

  assert.equal(traversal.status, 400);
  assert.equal(media.status, 415);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("allow"), "PUT, GET, DELETE");
  assert.equal(oversized.status, 413);
  assert.equal(bucket.calls.length, 0);
});

test("keeps health checks credential-free and metadata-free", async () => {
  const bucket = fakeBucket();
  const baseUrl = await startGateway(bucket);

  const response = await fetch(`${baseUrl}/healthz`);

  assert.equal(response.status, 200);
  assert.equal(await response.text(), "ok\n");
  assert.equal(bucket.calls.length, 0);
});
