import type { z } from "zod";

import {
  EditorialArticleListResponseSchema,
  EditorialGenerationRequestSchema,
  EditorialGenerationResponseSchema,
  EditorialSearchRequestSchema,
  EditorialSearchResponseSchema,
  type EditorialGenerationJob,
  type EditorialGenerationRequest,
  type EditorialSearchRequest,
  type EditorialSearchResponse,
} from "../../shared/editorial";
import { api, ApiError, type ApiRequestOptions } from "../api/client";

const EDITORIAL_API_ROOT = "/api/v1/editorial";
const EDITORIAL_IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]*$/u;

export type EditorialArticleListResponse = z.infer<
  typeof EditorialArticleListResponseSchema
>;

export interface EditorialGenerationResponse {
  readonly job: EditorialGenerationJob;
}

export type EditorialRequestOptions = Pick<
  ApiRequestOptions,
  "onUnauthorized" | "signal"
>;

interface SafeParser<T> {
  safeParse(value: unknown):
    | { readonly success: true; readonly data: T }
    | { readonly success: false };
}

function invalidRequest(message: string): ApiError {
  return new ApiError(0, "invalid_editorial_request", message);
}

function parseResponse<T>(schema: SafeParser<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ApiError(
      502,
      "invalid_response",
      "云端返回了无法识别的外刊数据，请稍后重试。",
    );
  }
  return parsed.data;
}

function generationPath(jobIdInput: string): string {
  const jobId = jobIdInput.trim();
  if (
    jobId.length === 0 ||
    jobId.length > 180 ||
    !EDITORIAL_IDENTIFIER_PATTERN.test(jobId)
  ) {
    throw invalidRequest("生成任务编号无效。");
  }
  return `${EDITORIAL_API_ROOT}/generations/${encodeURIComponent(jobId)}`;
}

export interface EditorialClient {
  search(
    request: EditorialSearchRequest,
    options?: EditorialRequestOptions,
  ): Promise<EditorialSearchResponse>;
  createGeneration(
    request: EditorialGenerationRequest,
    options?: EditorialRequestOptions,
  ): Promise<EditorialGenerationResponse>;
  getGeneration(
    jobId: string,
    options?: EditorialRequestOptions,
  ): Promise<EditorialGenerationResponse>;
  listArticles(
    options?: EditorialRequestOptions,
  ): Promise<EditorialArticleListResponse>;
}

async function search(
  requestInput: EditorialSearchRequest,
  options: EditorialRequestOptions = {},
): Promise<EditorialSearchResponse> {
  const request = EditorialSearchRequestSchema.safeParse(requestInput);
  if (!request.success) {
    throw invalidRequest("请输入 2 至 120 个字符的搜索主题。");
  }
  const response = await api.request<unknown>(`${EDITORIAL_API_ROOT}/search`, {
    ...options,
    method: "POST",
    body: request.data,
  });
  return parseResponse(EditorialSearchResponseSchema, response);
}

async function createGeneration(
  requestInput: EditorialGenerationRequest,
  options: EditorialRequestOptions = {},
): Promise<EditorialGenerationResponse> {
  const request = EditorialGenerationRequestSchema.safeParse(requestInput);
  if (!request.success) {
    throw invalidRequest("所选文章或学习基线无效，请重新选择。");
  }
  const response = await api.request<unknown>(
    `${EDITORIAL_API_ROOT}/generations`,
    {
      ...options,
      method: "POST",
      body: request.data,
    },
  );
  return parseResponse(EditorialGenerationResponseSchema, response);
}

async function getGeneration(
  jobId: string,
  options: EditorialRequestOptions = {},
): Promise<EditorialGenerationResponse> {
  const response = await api.request<unknown>(generationPath(jobId), options);
  return parseResponse(EditorialGenerationResponseSchema, response);
}

async function listArticles(
  options: EditorialRequestOptions = {},
): Promise<EditorialArticleListResponse> {
  const response = await api.request<unknown>(
    `${EDITORIAL_API_ROOT}/articles`,
    options,
  );
  return parseResponse(EditorialArticleListResponseSchema, response);
}

export const editorialApi: EditorialClient = {
  search,
  createGeneration,
  getGeneration,
  listArticles,
};
