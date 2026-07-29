import { Hono } from "hono";

import type { ErrorResponse, HealthResponse } from "../shared/contracts";
import type { Env } from "./env";
import {
  ApiError,
  apiErrorResponse,
  isApiError,
} from "./http/errors";
import { applyApiSecurityHeaders } from "./http/security-headers";
import { aiReviewRoutes } from "./routes/ai-review";
import { attemptRoutes } from "./routes/attempts";
import { authRoutes } from "./routes/auth";
import { catalogRoutes } from "./routes/catalog";
import { editorialRoutes } from "./routes/editorial";
import { practiceRoutes } from "./routes/practice";
import { progressRoutes } from "./routes/progress";
import { vocabularyRoutes } from "./routes/vocabulary";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (context, next) => {
  await next();
  context.res = applyApiSecurityHeaders(context.res);
});

app.get("/api/v1/health", (context) => {
  const body: HealthResponse = {
    schema_version: "health.v1",
    status: "ok",
    app_version: context.env.APP_VERSION,
  };

  return context.json(body, 200, {
    "Cache-Control": "no-store",
  });
});

app.route("/api/v1/catalog", catalogRoutes);
app.route("/api/v1/auth", authRoutes);
app.route("/api/v1/editorial", editorialRoutes);
app.route("/api/v1/practice", practiceRoutes);
app.route("/api/v1/ai-review", aiReviewRoutes);
app.route("/api/v1/attempts", attemptRoutes);
app.route("/api/v1/progress", progressRoutes);
app.route("/api/v1/vocabulary", vocabularyRoutes);

app.notFound(async (context) => {
  if (
    !context.req.path.startsWith("/api/") &&
    (context.req.method === "GET" || context.req.method === "HEAD") &&
    context.env.ASSETS !== undefined
  ) {
    return context.env.ASSETS.fetch(
      new Request(new URL("/index.html", context.req.url), {
        headers: context.req.raw.headers,
        method: context.req.method,
      }),
    );
  }

  const body: ErrorResponse = {
    error: {
      code: "not_found",
      message: "API route not found.",
    },
  };

  return context.json(body, 404, {
    "Cache-Control": "no-store",
  });
});

app.onError((error) => {
  if (isApiError(error)) {
    return apiErrorResponse(error);
  }

  return apiErrorResponse(
    new ApiError(500, "internal_error", "An unexpected error occurred."),
  );
});

export default app;
