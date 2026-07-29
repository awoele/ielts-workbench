import { getGoogleAccessToken, GoogleOAuthError } from "../google/oauth";

export const GCS_REQUEST_TIMEOUT_MS = 20_000;
export const GCS_MAX_OBJECT_BYTES = 100 * 1024 * 1024;
export const GCS_GATEWAY_MAX_OBJECT_BYTES = 32 * 1024 * 1024;

const BUCKET_PATTERN = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/u;
const OBJECT_KEY_PATTERN =
  /^editorial\/[A-Za-z0-9._-]+\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9._/-]+$/u;
const CONTENT_TYPE_PATTERN =
  /^(?:application\/(?:json|pdf|octet-stream)|text\/(?:html|plain|markdown)|image\/(?:avif|gif|jpeg|png|webp)|audio\/(?:mpeg|mp4|ogg|wav))$/u;

export type GcsStorageFailureKind =
  | "not_configured"
  | "invalid_input"
  | "timeout"
  | "not_found"
  | "quota_exhausted"
  | "provider_error"
  | "invalid_response";

export class GcsStorageError extends Error {
  constructor(
    readonly kind: GcsStorageFailureKind,
    readonly status: 400 | 404 | 502 | 503 | 504,
    message: string,
  ) {
    super(message);
    this.name = "GcsStorageError";
  }
}

export interface GcsStorageEnv {
  readonly GCS_GATEWAY_URL?: string;
  readonly GCS_GATEWAY_SECRET?: string;
  readonly GOOGLE_SERVICE_ACCOUNT_JSON_B64?: string;
  readonly GCS_BUCKET_NAME?: string;
}

export interface GcsStorageDependencies {
  readonly getAccessToken?: (env: GcsStorageEnv) => Promise<string>;
}

export interface GcsObjectWrite {
  readonly objectKey: string;
  readonly contentType: string;
  readonly body: string | Uint8Array | ArrayBuffer;
}

export interface GcsObjectMetadata {
  readonly objectKey: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly sha256: string;
}

export interface GcsObjectRead extends GcsObjectMetadata {
  readonly body: Uint8Array;
  readonly etag: string | null;
}

interface GatewayConfiguration {
  readonly baseUrl: string;
  readonly secret: string;
}

interface OAuthConfiguration {
  readonly bucket: string;
}

type StorageConfiguration =
  | { readonly kind: "gateway"; readonly gateway: GatewayConfiguration }
  | { readonly kind: "oauth"; readonly oauth: OAuthConfiguration };

function storageNotConfigured(): GcsStorageError {
  return new GcsStorageError(
    "not_configured",
    503,
    "Private editorial storage is not configured.",
  );
}

function safeSegment(value: string, pattern: RegExp, label: string): string {
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > 180 || !pattern.test(normalized)) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      `A valid editorial ${label} is required.`,
    );
  }
  return normalized;
}

export function editorialObjectKey(
  ownerId: string,
  articleSlug: string,
  fileName = "reader.v1.json",
): string {
  const owner = safeSegment(ownerId, /^[A-Za-z0-9][A-Za-z0-9._-]*$/u, "owner");
  const article = safeSegment(
    articleSlug,
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/u,
    "article slug",
  );
  const file = fileName.trim();
  if (
    file.length === 0 ||
    file.length > 512 ||
    file.startsWith("/") ||
    file.endsWith("/") ||
    file.split("/").some(
      (part) =>
        part.length === 0 ||
        part === "." ||
        part === ".." ||
        !/^[A-Za-z0-9._-]+$/u.test(part),
    )
  ) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      "A valid editorial file name is required.",
    );
  }
  return `editorial/${owner}/${article}/${file}`;
}

function configuredBucket(env: GcsStorageEnv): string {
  const bucket = env.GCS_BUCKET_NAME?.trim();
  if (
    bucket === undefined ||
    bucket.length < 3 ||
    bucket.length > 222 ||
    !BUCKET_PATTERN.test(bucket) ||
    bucket.includes("..")
  ) {
    throw storageNotConfigured();
  }
  return bucket;
}

function configuredGateway(env: GcsStorageEnv): GatewayConfiguration | null {
  const rawUrl = env.GCS_GATEWAY_URL?.trim() ?? "";
  const secret = env.GCS_GATEWAY_SECRET?.trim() ?? "";
  if (rawUrl.length === 0 && secret.length === 0) return null;
  if (rawUrl.length === 0 || secret.length < 32 || secret.length > 512) {
    throw storageNotConfigured();
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw storageNotConfigured();
  }
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".run.app") ||
    url.hostname === ".run.app" ||
    url.port.length > 0 ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.search.length > 0 ||
    url.hash.length > 0 ||
    (url.pathname !== "" && url.pathname !== "/")
  ) {
    throw storageNotConfigured();
  }
  return { baseUrl: url.origin, secret };
}

function configuredStorage(env: GcsStorageEnv): StorageConfiguration {
  const gateway = configuredGateway(env);
  if (gateway !== null) return { kind: "gateway", gateway };
  return { kind: "oauth", oauth: { bucket: configuredBucket(env) } };
}

function normalizedObjectKey(value: string): string {
  const objectKey = value.trim();
  if (
    objectKey.length === 0 ||
    objectKey.length > 1_024 ||
    !OBJECT_KEY_PATTERN.test(objectKey) ||
    objectKey.split("/").includes("..")
  ) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      "The editorial object key is invalid.",
    );
  }
  return objectKey;
}

function normalizedContentType(value: string): string {
  const contentType = value.trim().toLocaleLowerCase("en");
  if (contentType.length === 0 || contentType.length > 180 || !CONTENT_TYPE_PATTERN.test(contentType)) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      "The editorial content type is invalid.",
    );
  }
  return contentType;
}

function toBytes(value: string | Uint8Array | ArrayBuffer): Uint8Array {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Uint8Array) return value;
  return new Uint8Array(value);
}

async function sha256Hex(value: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", value);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function isTimeout(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    (Reflect.get(error, "name") === "TimeoutError" ||
      Reflect.get(error, "name") === "AbortError")
  );
}

function mapOAuthError(error: GoogleOAuthError): GcsStorageError {
  if (error.kind === "timeout") {
    return new GcsStorageError("timeout", 504, "Private editorial storage timed out.");
  }
  if (error.kind === "not_configured" || error.kind === "invalid_configuration") {
    return storageNotConfigured();
  }
  return new GcsStorageError(
    "provider_error",
    502,
    "Private editorial storage is temporarily unavailable.",
  );
}

async function accessToken(
  env: GcsStorageEnv,
  dependencies: GcsStorageDependencies,
): Promise<string> {
  try {
    return await (dependencies.getAccessToken ?? getGoogleAccessToken)(env);
  } catch (error) {
    if (error instanceof GoogleOAuthError) throw mapOAuthError(error);
    throw new GcsStorageError(
      "provider_error",
      502,
      "Private editorial storage is temporarily unavailable.",
    );
  }
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(GCS_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new GcsStorageError("timeout", 504, "Private editorial storage timed out.");
    }
    throw new GcsStorageError(
      "provider_error",
      502,
      "Private editorial storage is temporarily unavailable.",
    );
  }
}

function objectEndpoint(bucket: string, objectKey: string): string {
  return `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectKey)}`;
}

function uploadEndpoint(bucket: string, objectKey: string): string {
  const query = new URLSearchParams({
    uploadType: "media",
    name: objectKey,
  });
  return `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?${query.toString()}`;
}

function encodePathSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/gu, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function gatewayObjectEndpoint(baseUrl: string, objectKey: string): string {
  const encodedKey = objectKey.split("/").map(encodePathSegment).join("/");
  return `${baseUrl}/objects/${encodedKey}`;
}

async function storageRequest(
  env: GcsStorageEnv,
  configuration: StorageConfiguration,
  objectKey: string,
  operation: {
    readonly gatewayMethod: "PUT" | "GET" | "DELETE";
    readonly oauthMethod: "POST" | "GET" | "DELETE";
    readonly oauthUrl: (bucket: string) => string;
    readonly headers?: HeadersInit;
    readonly body?: Uint8Array;
  },
  dependencies: GcsStorageDependencies,
): Promise<Response> {
  if (configuration.kind === "gateway") {
    if (
      operation.body !== undefined &&
      operation.body.byteLength > GCS_GATEWAY_MAX_OBJECT_BYTES
    ) {
      throw new GcsStorageError(
        "invalid_input",
        400,
        "Editorial content exceeds the private storage gateway limit.",
      );
    }
    const headers = new Headers(operation.headers);
    headers.set("X-Ielts-Gcs-Gateway-Key", configuration.gateway.secret);
    return request(
      gatewayObjectEndpoint(configuration.gateway.baseUrl, objectKey),
      {
        method: operation.gatewayMethod,
        headers,
        body: operation.body,
      },
    );
  }

  const headers = new Headers(operation.headers);
  headers.set("Authorization", `Bearer ${await accessToken(env, dependencies)}`);
  return request(operation.oauthUrl(configuration.oauth.bucket), {
    method: operation.oauthMethod,
    headers,
    body: operation.body,
  });
}

function providerFailure(status: number): never {
  if (status === 404) {
    throw new GcsStorageError("not_found", 404, "Editorial content was not found.");
  }
  if (status === 413) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      "Editorial content exceeds the private storage gateway limit.",
    );
  }
  if (status === 429) {
    throw new GcsStorageError(
      "quota_exhausted",
      503,
      "Private editorial storage quota is unavailable.",
    );
  }
  throw new GcsStorageError(
    "provider_error",
    502,
    "Private editorial storage is temporarily unavailable.",
  );
}

export async function putPrivateObject(
  env: GcsStorageEnv,
  input: GcsObjectWrite,
  dependencies: GcsStorageDependencies = {},
): Promise<GcsObjectMetadata> {
  const configuration = configuredStorage(env);
  const objectKey = normalizedObjectKey(input.objectKey);
  const contentType = normalizedContentType(input.contentType);
  const body = toBytes(input.body);
  if (body.byteLength > GCS_MAX_OBJECT_BYTES) {
    throw new GcsStorageError(
      "invalid_input",
      400,
      "Editorial content exceeds the private storage limit.",
    );
  }

  const response = await storageRequest(
    env,
    configuration,
    objectKey,
    {
      gatewayMethod: "PUT",
      oauthMethod: "POST",
      oauthUrl: (bucket) => uploadEndpoint(bucket, objectKey),
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      },
      body,
    },
    dependencies,
  );
  if (!response.ok) providerFailure(response.status);

  return {
    objectKey,
    contentType,
    byteSize: body.byteLength,
    sha256: await sha256Hex(body),
  };
}

export async function getPrivateObject(
  env: GcsStorageEnv,
  rawObjectKey: string,
  dependencies: GcsStorageDependencies = {},
): Promise<GcsObjectRead> {
  const configuration = configuredStorage(env);
  const objectKey = normalizedObjectKey(rawObjectKey);
  const response = await storageRequest(
    env,
    configuration,
    objectKey,
    {
      gatewayMethod: "GET",
      oauthMethod: "GET",
      oauthUrl: (bucket) => `${objectEndpoint(bucket, objectKey)}?alt=media`,
    },
    dependencies,
  );
  if (!response.ok) providerFailure(response.status);
  const declaredLength = Number(response.headers.get("Content-Length"));
  const responseLimit =
    configuration.kind === "gateway"
      ? GCS_GATEWAY_MAX_OBJECT_BYTES
      : GCS_MAX_OBJECT_BYTES;
  if (Number.isFinite(declaredLength) && declaredLength > responseLimit) {
    throw new GcsStorageError(
      "invalid_response",
      502,
      "Private editorial storage returned an invalid response.",
    );
  }
  const body = new Uint8Array(await response.arrayBuffer());
  if (body.byteLength > responseLimit) {
    throw new GcsStorageError(
      "invalid_response",
      502,
      "Private editorial storage returned an invalid response.",
    );
  }
  const responseType = response.headers.get("Content-Type")?.split(";", 1)[0] ?? "";
  let contentType: string;
  try {
    contentType = normalizedContentType(responseType);
  } catch {
    throw new GcsStorageError(
      "invalid_response",
      502,
      "Private editorial storage returned an invalid response.",
    );
  }
  return {
    objectKey,
    contentType,
    byteSize: body.byteLength,
    sha256: await sha256Hex(body),
    body,
    etag: response.headers.get("ETag"),
  };
}

export async function deletePrivateObject(
  env: GcsStorageEnv,
  rawObjectKey: string,
  dependencies: GcsStorageDependencies = {},
): Promise<void> {
  const configuration = configuredStorage(env);
  const objectKey = normalizedObjectKey(rawObjectKey);
  const response = await storageRequest(
    env,
    configuration,
    objectKey,
    {
      gatewayMethod: "DELETE",
      oauthMethod: "DELETE",
      oauthUrl: (bucket) => objectEndpoint(bucket, objectKey),
    },
    dependencies,
  );
  if (response.ok || response.status === 404) return;
  providerFailure(response.status);
}
