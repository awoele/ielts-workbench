import { ApiError } from "./errors";

export async function readBoundedJson(
  request: Request,
  limitBytes: number,
): Promise<unknown> {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    throw new ApiError(
      415,
      "unsupported_media_type",
      "Request body must use application/json.",
    );
  }

  const declaredLength = request.headers.get("Content-Length");
  if (
    declaredLength !== null &&
    /^\d+$/u.test(declaredLength) &&
    Number(declaredLength) > limitBytes
  ) {
    throw new ApiError(
      413,
      "payload_too_large",
      `Request body exceeds ${limitBytes} bytes.`,
    );
  }

  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  if (request.body !== null) {
    const reader = request.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      byteLength += value.byteLength;
      if (byteLength > limitBytes) {
        await reader.cancel();
        throw new ApiError(
          413,
          "payload_too_large",
          `Request body exceeds ${limitBytes} bytes.`,
        );
      }
      chunks.push(value);
    }
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false,
    }).decode(bytes);
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(
      400,
      "invalid_json",
      "Request body must be valid JSON.",
    );
  }
}
