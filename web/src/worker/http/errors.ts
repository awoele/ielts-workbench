import type { ErrorResponse } from "../../shared/contracts";
import { applyApiSecurityHeaders } from "./security-headers";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Readonly<Record<string, string>>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields === undefined ? undefined : { ...fields };
  }
}

export function apiErrorResponse(error: ApiError): Response {
  const body: ErrorResponse = {
    error: {
      code: error.code,
      message: error.message,
      ...(error.fields === undefined ? {} : { fields: { ...error.fields } }),
    },
  };

  return applyApiSecurityHeaders(
    new Response(JSON.stringify(body), {
      status: error.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
    }),
    { private: true },
  );
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
