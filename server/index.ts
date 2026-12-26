import dotenv from "dotenv";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRIMUS_EXTENSION_ID } from "../src/lib/crypto";
import { parseProofText, verifyProof } from "../src/lib/proofs";
import {
  PUBLIC_X_TEMPLATE_ID,
  TEMPLATE_SLUGS,
  isTemplateSlug,
} from "../src/lib/templates";
import type {
  PrimusEnv,
  PrimusStatus,
  PrimusTemplateConfig,
  TemplateSlug,
} from "../src/lib/types";
import { DemoFetchError, fetchDemoProfile } from "./demo";

dotenv.config({ quiet: true });

const SDK_VERSION = "0.3.16";
const DEFAULT_PORT = 8787;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                               */
/* -------------------------------------------------------------------------- */

const appId = (process.env.PRIMUS_APP_ID ?? "").trim();
const appSecret = (process.env.PRIMUS_APP_SECRET ?? "").trim();
const configured = appId.length > 0 && appSecret.length > 0;
const primusEnv: PrimusEnv =
  (process.env.PRIMUS_ENV ?? "").trim().toLowerCase() === "development"
    ? "development"
    : "production";

function envTemplate(name: string): string | null {
  const value = (process.env[name] ?? "").trim();
  return value.length >= 8 ? value : null;
}

const templates: PrimusTemplateConfig = configured
  ? {
      x: envTemplate("PRIMUS_TEMPLATE_X") ?? PUBLIC_X_TEMPLATE_ID,
      github: envTemplate("PRIMUS_TEMPLATE_GITHUB"),
      hackernews: envTemplate("PRIMUS_TEMPLATE_HACKERNEWS"),
    }
  : { x: null, github: null, hackernews: null };

const allowedTemplates: string[] = TEMPLATE_SLUGS.map((slug) => templates[slug]).filter(
  (value): value is string => typeof value === "string",
);

function getStatus(): PrimusStatus {
  return {
    configured,
    appId: configured ? appId : null,
    templates,
    env: primusEnv,
    extensionId: PRIMUS_EXTENSION_ID,
    sdkVersion: SDK_VERSION,
    serverTime: Date.now(),
  };
}

/* -------------------------------------------------------------------------- */
/* App                                                                         */
/* -------------------------------------------------------------------------- */

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, service: "signet" });
});

app.get("/api/status", (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(getStatus());
});

app.get("/api/demo/fetch/:template", async (req: Request, res: Response) => {
  const slug = req.params.template;
  if (!isTemplateSlug(slug)) {
    res.status(404).json({ error: "Unknown credential template." });
    return;
  }
  const handle = typeof req.query.handle === "string" ? req.query.handle : "";
  try {
    const result = await fetchDemoProfile(slug as TemplateSlug, handle);
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  } catch (error) {
    if (error instanceof DemoFetchError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error("[signet] demo fetch failed:", error);
    res.status(500).json({ error: "The server could not read that public profile." });
  }
});

app.post("/api/verify", async (req: Request, res: Response) => {
  const rawProof: unknown = req.body?.proof;
  let proof: unknown;
  if (typeof rawProof === "string") {
    const parsed = parseProofText(rawProof);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    proof = parsed.value;
  } else {
    proof = rawProof;
  }
  if (proof === undefined || proof === null) {
    res.status(400).json({ error: "Send a proof object (or token string) as `proof`." });
    return;
  }
  try {
    const report = await verifyProof(proof, { status: getStatus() });
    res.setHeader("Cache-Control", "no-store");
    res.json(report);
  } catch (error) {
    console.error("[signet] verification failed:", error);
    res.status(500).json({ error: "The verification engine hit an unexpected error." });
  }
});

app.post("/api/primus/sign", async (req: Request, res: Response) => {
  if (!configured) {
    res.status(503).json({
      error:
        "Live Primus mode is not configured on this server. Add PRIMUS_APP_ID and PRIMUS_APP_SECRET to .env and restart.",
    });
    return;
  }

  const signParams: unknown = req.body?.signParams;
  if (typeof signParams !== "string" || signParams.length === 0 || signParams.length > 40_000) {
    res.status(400).json({ error: "`signParams` must be a non-empty JSON string." });
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(signParams);
  } catch {
    res.status(400).json({ error: "`signParams` is not valid JSON." });
    return;
  }

  const attRequest = isRecord(parsed) ? parsed.attRequest : undefined;
  const requestedAppId = isRecord(attRequest) ? attRequest.appId : undefined;
  const requestedTemplate = isRecord(attRequest) ? attRequest.attTemplateID : undefined;

  if (requestedAppId !== appId) {
    res.status(403).json({ error: "This request targets a different Primus appId." });
    return;
  }
  if (typeof requestedTemplate !== "string" || !allowedTemplates.includes(requestedTemplate)) {
    res.status(403).json({
      error: "This request uses a template that is not allowlisted on the Signet server.",
    });
    return;
  }

  try {
    const sdk = await import("@primuslabs/zktls-js-sdk");
    const signer = new sdk.PrimusZKTLS();
    await signer.init(appId, appSecret, { env: primusEnv });
    const signedRequestStr = await signer.sign(signParams);
    res.setHeader("Cache-Control", "no-store");
    res.json({ signedRequestStr });
  } catch (error) {
    console.error("[signet] Primus signing failed:", error);
    res.status(500).json({
      error:
        "The signing server could not sign this Primus request. Check PRIMUS_APP_SECRET and server logs.",
    });
  }
});

app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API route not found." });
});

/* -------------------------------------------------------------------------- */
/* Static web app (production build)                                           */
/* -------------------------------------------------------------------------- */

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(currentDir, "..", "dist");
const indexHtml = path.join(distDir, "index.html");

if (existsSync(indexHtml)) {
  app.use(express.static(distDir, { index: false }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexHtml);
  });
} else {
  app.get("/", (_req: Request, res: Response) => {
    res
      .type("text/plain")
      .send(
        "Signet API is running. Start the UI with `npm run dev`, or build it with `npm run build` and restart.",
      );
  });
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const status =
    isRecord(error) && typeof error.status === "number" ? error.status : 500;
  if (status === 413) {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  if (status === 400) {
    res.status(400).json({ error: "Request body is not valid JSON." });
    return;
  }
  console.error("[signet] unhandled error:", error);
  res
    .status(status >= 400 && status < 600 ? status : 500)
    .json({ error: "Unexpected server error." });
});

/* -------------------------------------------------------------------------- */
/* Listen                                                                      */
/* -------------------------------------------------------------------------- */

const envPort = Number(process.env.PORT);
const port = Number.isFinite(envPort) && envPort > 0 ? envPort : DEFAULT_PORT;

app.listen(port, () => {
  console.log(`[signet] server ready at http://localhost:${port}`);
  console.log(
    configured
      ? `[signet] live Primus mode enabled (${primusEnv}) · templates: ${allowedTemplates.join(", ")}`
      : "[signet] demo mode — set PRIMUS_APP_ID and PRIMUS_APP_SECRET in .env to enable live Primus zkTLS",
  );
});
