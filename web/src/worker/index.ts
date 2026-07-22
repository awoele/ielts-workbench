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
import { authRoutes } from "./routes/auth";
import { catalogRoutes } from "./routes/catalog";
import { practiceRoutes } from "./routes/practice";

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
app.route("/api/v1/practice", practiceRoutes);
app.route("/api/v1/ai-review", aiReviewRoutes);

app.notFound((context) => {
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
