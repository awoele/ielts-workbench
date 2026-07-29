import type { z } from "zod";

import {
  EditorialArticleResponseSchema,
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
export type EditorialArticleResponse = z.infer<
  typeof EditorialArticleResponseSchema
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

function articleApiPath(slugInput: string): string {
  const slug = slugInput.trim();
  if (
    slug.length === 0 ||
    slug.length > 180 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug)
  ) {
    throw invalidRequest("外刊编号无效。");
  }
  return `${EDITORIAL_API_ROOT}/articles/${encodeURIComponent(slug)}`;
}

export function editorialAssetPath(
  articleSlugInput: string,
  assetIdInput: string,
): string {
  const assetId = assetIdInput.trim();
  if (
    assetId.length === 0 ||
    assetId.length > 180 ||
    !EDITORIAL_IDENTIFIER_PATTERN.test(assetId)
  ) {
    throw invalidRequest("附件编号无效。");
  }
  return `${articleApiPath(articleSlugInput)}/assets/${encodeURIComponent(assetId)}`;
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
  getArticle(
    slug: string,
    options?: EditorialRequestOptions,
  ): Promise<EditorialArticleResponse>;
  deleteArticle(
    slug: string,
    options?: EditorialRequestOptions,
  ): Promise<void>;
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

async function getArticle(
  slug: string,
  options: EditorialRequestOptions = {},
): Promise<EditorialArticleResponse> {
  const response = await api.request<unknown>(articleApiPath(slug), options);
  return parseResponse(EditorialArticleResponseSchema, response);
}

async function deleteArticle(
  slug: string,
  options: EditorialRequestOptions = {},
): Promise<void> {
  await api.request<void>(articleApiPath(slug), {
    ...options,
    method: "DELETE",
  });
}

export const editorialApi: EditorialClient = {
  search,
  createGeneration,
  getGeneration,
  listArticles,
  getArticle,
  deleteArticle,
};
