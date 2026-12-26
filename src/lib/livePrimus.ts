import type {
  PrimusRawAttestation,
  PrimusStatus,
  ProofEnvelope,
  TemplateSlug,
  VerificationReport,
} from "./types";
import { buildPrimusEnvelope } from "./proofs";
import { ApiError, apiSignPrimusRequest, apiVerifyProof, describeError } from "./api";
import { PRIMUS_EXTENSION_URL } from "./crypto";

export type LiveStage = "init" | "sign" | "attest" | "verify";

export class LivePrimusError extends Error {
  code?: string;
  stage: LiveStage;
  hint?: string;
  report?: VerificationReport;

  constructor(
    message: string,
    stage: LiveStage,
    options: { code?: string; hint?: string; report?: VerificationReport } = {},
  ) {
    super(message);
    this.name = "LivePrimusError";
    this.stage = stage;
    this.code = options.code;
    this.hint = options.hint;
    this.report = options.report;
  }
}

function extractCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

function mapPrimusError(error: unknown, stage: "init" | "attest"): LivePrimusError {
  const code = extractCode(error);
  const rawMessage =
    error instanceof Error && error.message
      ? error.message
      : "The Primus SDK reported an unknown error.";

  if (code === "00006") {
    return new LivePrimusError("The Primus browser extension wasn't detected.", stage, {
      code,
      hint: `Install the Primus extension from the Chrome Web Store (${PRIMUS_EXTENSION_URL}), enable it, reload this page, then try again. You can always switch to Demo mode.`,
    });
  }
  if (code === "00003") {
    return new LivePrimusError(
      "Another Primus attestation is already running in this tab.",
      stage,
      {
        code,
        hint: "Finish or close the previous Primus tab, wait a few seconds, then try again.",
      },
    );
  }
  if (code === "00002" || code === "01000") {
    return new LivePrimusError("The attestation timed out before the attestor finished.", stage, {
      code,
      hint: "Make sure you completed the sign-in in the Primus tab, then try again.",
    });
  }
  return new LivePrimusError(rawMessage, stage, {
    code,
    hint: "Check the Primus extension, your session on the data source, and your app's quota in Primus Developer Hub.",
  });
}

export interface MintLiveInput {
  status: PrimusStatus;
  template: TemplateSlug;
  recipient: string;
  onStage?: (stage: LiveStage, message: string) => void;
}

/**
 * Runs a real Primus zkTLS attestation in the browser:
 * SDK init → server-signed request → extension attestation → local envelope → verify.
 */
export async function mintLivePrimusProof(input: MintLiveInput): Promise<ProofEnvelope> {
  const { status, template, recipient, onStage } = input;
  const templateId = status.templates[template];

  if (!status.configured || !status.appId) {
    throw new LivePrimusError("Live Primus mode is not configured on this server.", "init", {
      hint: "Add PRIMUS_APP_ID and PRIMUS_APP_SECRET to .env, restart the server, then reload.",
    });
  }
  if (!templateId) {
    throw new LivePrimusError(`No live Primus template is configured for ${template}.`, "init", {
      hint: "Add a template ID for this source to .env or pick a source with a live template.",
    });
  }

  const ua = navigator.userAgent.toLowerCase();
  if (/android|iphone|ipad/.test(ua)) {
    throw new LivePrimusError(
      "Live attestation needs a desktop browser with the Primus extension.",
      "init",
      { hint: "Use Demo mode on this device, or open Signet on a desktop browser." },
    );
  }

  onStage?.("init", "Connecting to the Primus extension…");

  let sdk: typeof import("@primuslabs/zktls-js-sdk");
  try {
    sdk = await import("@primuslabs/zktls-js-sdk");
  } catch {
    throw new LivePrimusError("The Primus browser SDK failed to load.", "init", {
      hint: "Reload the page and try again.",
    });
  }

  const primus = new sdk.PrimusZKTLS();
  try {
    await primus.init(status.appId, "", { platform: "pc", env: status.env });
  } catch (error) {
    throw mapPrimusError(error, "init");
  }

  onStage?.("sign", "Signing the attestation request on the Signet server…");

  const request = primus.generateRequestParams(templateId, recipient, {
    attMode: { algorithmType: "proxytls", resultType: "plain" },
    timeout: 180_000,
    closeDataSourceOnProofComplete: true,
  });
  const signParams = request.toJsonString();

  let signedRequestStr: string;
  try {
    signedRequestStr = await apiSignPrimusRequest(signParams);
  } catch (error) {
    throw new LivePrimusError(describeError(error), "sign", {
      hint: "Make sure .env has a valid PRIMUS_APP_ID and PRIMUS_APP_SECRET, then restart the server.",
    });
  }

  onStage?.(
    "attest",
    "Complete the sign-in in the Primus tab. This usually takes a few seconds…",
  );

  let raw: unknown;
  try {
    raw = await primus.startAttestation(signedRequestStr);
  } catch (error) {
    throw mapPrimusError(error, "attest");
  }

  onStage?.("verify", "Checking the attestor signature and binding it to your passport…");

  let envelope: ProofEnvelope;
  try {
    envelope = buildPrimusEnvelope({
      raw: raw as PrimusRawAttestation,
      template,
      templateId,
      env: status.env,
    });
  } catch (error) {
    throw new LivePrimusError(describeError(error), "verify", {
      hint: "The attestation arrived, but its claims didn't match what this credential expects. Check the template's response fields (see Setup).",
    });
  }

  let report: VerificationReport;
  try {
    report = await apiVerifyProof(envelope);
  } catch (error) {
    if (error instanceof ApiError) {
      throw new LivePrimusError(error.message, "verify");
    }
    throw new LivePrimusError(describeError(error), "verify");
  }

  if (!report.valid) {
    throw new LivePrimusError(
      "The attestation arrived, but verification rejected it. Nothing was added to your passport.",
      "verify",
      { report, hint: "Review the failed checks in the verification report." },
    );
  }

  return envelope;
}
