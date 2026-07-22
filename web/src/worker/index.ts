import { Hono } from "hono";

import type { ErrorResponse, HealthResponse } from "../shared/contracts";
import type { Env } from "./env";
import { catalogRoutes } from "./routes/catalog";

const app = new Hono<{ Bindings: Env }>();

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

export default app;
