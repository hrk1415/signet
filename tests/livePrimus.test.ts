import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdkState = vi.hoisted(() => ({
  init: vi.fn<
    (appId: string, appSecret?: string, options?: { platform?: string; env?: string }) => Promise<unknown>
  >(),
  generateRequestParams: vi.fn<(...args: unknown[]) => { toJsonString: () => string }>(),
  startAttestation: vi.fn<(signedRequest: string) => Promise<unknown>>(),
}));

vi.mock("@primuslabs/zktls-js-sdk", () => ({
  PrimusZKTLS: class {
    init = sdkState.init;
    generateRequestParams = sdkState.generateRequestParams;
    startAttestation = sdkState.startAttestation;
  },
}));

const apiState = vi.hoisted(() => ({
  sign: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    apiSignPrimusRequest: apiState.sign,
    apiVerifyProof: apiState.verify,
  };
});

import { ApiError } from "../src/lib/api";
import { LivePrimusError, mintLivePrimusProof } from "../src/lib/livePrimus";
import type { LiveStage } from "../src/lib/livePrimus";
import {
  PRIMUS_ATTESTORS,
  PRIMUS_EXTENSION_ID,
  PRIMUS_EXTENSION_URL,
} from "../src/lib/crypto";
import { DAY_MS, PUBLIC_X_TEMPLATE_ID } from "../src/lib/templates";
import type {
  PrimusRawAttestation,
  PrimusStatus,
  ProofEnvelope,
  VerificationReport,
} from "../src/lib/types";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const RECIPIENT = "0x3333333333333333333333333333333333333333";
const GITHUB_TEMPLATE_ID = "tpl-github-live";
const HN_TEMPLATE_ID = "tpl-hn-live";
const SIGN_PARAMS = JSON.stringify({
  attRequest: { appId: "app_signet_test", attTemplateID: GITHUB_TEMPLATE_ID },
});
const SIGNED_REQUEST = "signed-attestation-request";

function makeStatus(overrides: Partial<PrimusStatus> = {}): PrimusStatus {
  return {
    configured: true,
    appId: "app_signet_test",
    templates: {
      x: PUBLIC_X_TEMPLATE_ID,
      github: GITHUB_TEMPLATE_ID,
      hackernews: HN_TEMPLATE_ID,
    },
    env: "production",
    extensionId: PRIMUS_EXTENSION_ID,
    sdkVersion: "0.3.16",
    serverTime: NOW,
    ...overrides,
  };
}

function makeRaw(overrides: Partial<PrimusRawAttestation> = {}): PrimusRawAttestation {
  const base: PrimusRawAttestation = {
    recipient: RECIPIENT,
    request: {
      url: "https://api.github.com/users/octocat",
      header: "{}",
      method: "GET",
      body: "",
    },
    reponseResolve: [],
    data: JSON.stringify({
      login: "octocat",
      followers: 700,
      public_repos: 20,
      account_age_years: 6.5,
    }),
    attConditions: "",
    timestamp: NOW - 60_000,
    additionParams: "",
    attestors: [{ attestorAddr: PRIMUS_ATTESTORS.production, url: "https://primuslabs.xyz" }],
    signatures: [`0x${"ab".repeat(65)}`],
    ...overrides,
  };
  return base;
}

function validReport(envelope: ProofEnvelope): VerificationReport {
  return {
    valid: true,
    mode: envelope.mode,
    template: envelope.template,
    checks: [
      { id: "structure", label: "Envelope structure", ok: true, detail: "ok" },
      { id: "issuer", label: "Attestor signature", ok: true, detail: "ok" },
    ],
    claims: envelope.claims,
    level: envelope.level,
    trustLabel: "Valid Primus proof",
    trustNote: "Verified with the official Primus zkTLS SDK.",
    verifiedAt: NOW,
  };
}

function codeError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function setupSdkDefaults() {
  sdkState.init.mockResolvedValue(true);
  sdkState.generateRequestParams.mockReturnValue({ toJsonString: () => SIGN_PARAMS });
  sdkState.startAttestation.mockResolvedValue(makeRaw());
  apiState.sign.mockResolvedValue(SIGNED_REQUEST);
  apiState.verify.mockImplementation(async (envelope: ProofEnvelope) => validReport(envelope));
}

beforeEach(() => {
  vi.clearAllMocks();
  setupSdkDefaults();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function expectLiveError(
  promise: Promise<unknown>,
  expected: { stage: LiveStage; message?: RegExp; code?: string; hint?: RegExp },
): Promise<LivePrimusError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(LivePrimusError);
    const liveError = error as LivePrimusError;
    expect(liveError.stage).toBe(expected.stage);
    if (expected.message) expect(liveError.message).toMatch(expected.message);
    if (expected.code) expect(liveError.code).toBe(expected.code);
    if (expected.hint) expect(liveError.hint).toMatch(expected.hint);
    return liveError;
  }
  throw new Error("Expected mintLivePrimusProof to reject, but it resolved.");
}

describe("mintLivePrimusProof — full browser flow", () => {
  it("runs init → sign → attest → verify and returns the live envelope", async () => {
    const stages: Array<{ stage: LiveStage; message: string }> = [];
    const status = makeStatus();

    const envelope = await mintLivePrimusProof({
      status,
      template: "github",
      recipient: RECIPIENT,
      onStage: (stage, message) => stages.push({ stage, message }),
    });

    expect(stages.map((item) => item.stage)).toEqual(["init", "sign", "attest", "verify"]);
    expect(stages[0].message).toMatch(/Connecting to the Primus extension/);
    expect(stages[1].message).toMatch(/Signing the attestation request/);
    expect(stages[2].message).toMatch(/Complete the sign-in/);
    expect(stages[3].message).toMatch(/Checking the attestor signature/);

    // 1. SDK init with the public appId, blank secret and env/platform options.
    expect(sdkState.init).toHaveBeenCalledWith(status.appId, "", {
      platform: "pc",
      env: "production",
    });

    // 2. Request params are built for the allowlisted template and bound to the recipient.
    expect(sdkState.generateRequestParams).toHaveBeenCalledWith(GITHUB_TEMPLATE_ID, RECIPIENT, {
      attMode: { algorithmType: "proxytls", resultType: "plain" },
      timeout: 180_000,
      closeDataSourceOnProofComplete: true,
    });

    // 3. The server alone signs the request.
    expect(apiState.sign).toHaveBeenCalledWith(SIGN_PARAMS);
    expect(apiState.sign).toHaveBeenCalledTimes(1);

    // 4. The extension runs the attestation on the signed request.
    expect(sdkState.startAttestation).toHaveBeenCalledWith(SIGNED_REQUEST);

    // 5. The envelope is decoded, submitted server-side and returned.
    expect(apiState.verify).toHaveBeenCalledTimes(1);
    const submitted = apiState.verify.mock.calls[0][0] as ProofEnvelope;
    expect(submitted.mode).toBe("primus");
    expect(submitted.template).toBe("github");
    expect(submitted.templateId).toBe(GITHUB_TEMPLATE_ID);
    expect(submitted.recipient).toBe(RECIPIENT);
    expect(submitted.claims).toEqual({
      login: "octocat",
      followers: 700,
      public_repos: 20,
      account_age_years: 6.5,
    });
    expect(submitted.level).toEqual({ tier: 4, label: "Fellow" });
    expect(submitted.attestor).toBe(PRIMUS_ATTESTORS.production);
    expect(submitted.issuedAt).toBe(NOW - 60_000);
    expect(submitted.expiresAt).toBe(NOW - 60_000 + 30 * DAY_MS);

    expect(envelope).toBe(submitted);
    expect(envelope.raw).toEqual(makeRaw());
  });

  it("supports the public X template with a development environment", async () => {
    const status = makeStatus({ env: "development" });
    sdkState.startAttestation.mockResolvedValue(
      makeRaw({
        request: {
          url: "https://api.x.com/1.1/account/settings.json",
          header: "{}",
          method: "GET",
          body: "",
        },
        data: JSON.stringify({ screen_name: "primus_labs" }),
      }),
    );

    const envelope = await mintLivePrimusProof({
      status,
      template: "x",
      recipient: RECIPIENT,
    });

    expect(sdkState.init).toHaveBeenCalledWith(status.appId, "", {
      platform: "pc",
      env: "development",
    });
    expect(sdkState.generateRequestParams).toHaveBeenCalledWith(
      PUBLIC_X_TEMPLATE_ID,
      RECIPIENT,
      expect.any(Object),
    );
    expect(envelope.template).toBe("x");
    expect(envelope.templateId).toBe(PUBLIC_X_TEMPLATE_ID);
    expect(envelope.claims).toEqual({ screen_name: "primus_labs" });
    expect(envelope.level).toEqual({ tier: 1, label: "Verified Handle" });
    expect(envelope.attestor).toBe(PRIMUS_ATTESTORS.development);
  });

  it("decodes Hacker News live attestations", async () => {
    sdkState.startAttestation.mockResolvedValue(
      makeRaw({
        request: {
          url: "https://hacker-news.firebaseio.com/v0/user/pg.json",
          header: "{}",
          method: "GET",
          body: "",
        },
        data: JSON.stringify({ id: "pg", karma: 157_316, account_age_years: 19.4 }),
      }),
    );

    const envelope = await mintLivePrimusProof({
      status: makeStatus(),
      template: "hackernews",
      recipient: RECIPIENT,
    });

    expect(sdkState.generateRequestParams).toHaveBeenCalledWith(
      HN_TEMPLATE_ID,
      RECIPIENT,
      expect.any(Object),
    );
    expect(envelope.template).toBe("hackernews");
    expect(envelope.level).toEqual({ tier: 4, label: "Veteran" });
  });
});

describe("mintLivePrimusProof — configuration and environment errors", () => {
  it("refuses to start when live mode is not configured", async () => {
    const status = makeStatus({
      configured: false,
      appId: null,
      templates: { x: null, github: null, hackernews: null },
    });
    await expectLiveError(
      mintLivePrimusProof({ status, template: "github", recipient: RECIPIENT }),
      {
        stage: "init",
        message: /not configured/,
        hint: /PRIMUS_APP_ID and PRIMUS_APP_SECRET/,
      },
    );
    expect(sdkState.init).not.toHaveBeenCalled();
  });

  it("refuses to start when the template has no live id", async () => {
    const status = makeStatus({
      templates: { x: PUBLIC_X_TEMPLATE_ID, github: null, hackernews: null },
    });
    await expectLiveError(
      mintLivePrimusProof({ status, template: "github", recipient: RECIPIENT }),
      {
        stage: "init",
        message: /No live Primus template is configured for github/,
        hint: /Add a template ID/,
      },
    );
    expect(sdkState.init).not.toHaveBeenCalled();
  });

  it("refuses mobile browsers", async () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148",
    });
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "x", recipient: RECIPIENT }),
      {
        stage: "init",
        message: /desktop browser/,
        hint: /Use Demo mode on this device/,
      },
    );
    expect(sdkState.init).not.toHaveBeenCalled();
  });

  it("translates a missing extension into an actionable hint", async () => {
    sdkState.init.mockRejectedValueOnce(codeError("extension missing", "00006"));
    const error = await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "x", recipient: RECIPIENT }),
      {
        stage: "init",
        message: /extension wasn't detected/,
        code: "00006",
        hint: /Chrome Web Store/,
      },
    );
    expect(error.hint).toContain(PRIMUS_EXTENSION_URL);
    expect(sdkState.generateRequestParams).not.toHaveBeenCalled();
  });

  it("passes through unknown SDK init errors with generic guidance", async () => {
    sdkState.init.mockRejectedValueOnce(codeError("quote unavailable", "99999"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "x", recipient: RECIPIENT }),
      {
        stage: "init",
        message: /quote unavailable/,
        code: "99999",
        hint: /Primus extension/,
      },
    );
  });
});

describe("mintLivePrimusProof — stage failures", () => {
  it("reports a failed server signature at the sign stage", async () => {
    apiState.sign.mockRejectedValueOnce(new Error("Signing server unavailable"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "sign",
        message: /Signing server unavailable/,
        hint: /PRIMUS_APP_ID and PRIMUS_APP_SECRET/,
      },
    );
    expect(sdkState.startAttestation).not.toHaveBeenCalled();
    expect(apiState.verify).not.toHaveBeenCalled();
  });

  it("translates a concurrent attestation error", async () => {
    sdkState.startAttestation.mockRejectedValueOnce(codeError("busy", "00003"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "attest",
        message: /already running/,
        code: "00003",
        hint: /previous Primus tab/,
      },
    );
    expect(apiState.verify).not.toHaveBeenCalled();
  });

  it("translates an attestation timeout", async () => {
    sdkState.startAttestation.mockRejectedValueOnce(codeError("timeout", "01000"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "attest",
        message: /timed out/,
        code: "01000",
        hint: /sign-in/,
      },
    );
  });

  it("maps a failed startAttestation call with 00002 to a timeout hint", async () => {
    sdkState.startAttestation.mockRejectedValueOnce(codeError("poll timeout", "00002"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      { stage: "attest", message: /timed out/, code: "00002" },
    );
  });

  it("reports generic attestation failures", async () => {
    sdkState.startAttestation.mockRejectedValueOnce(new Error("User closed the tab"));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "attest",
        message: /User closed the tab/,
        hint: /Check the Primus extension/,
      },
    );
  });

  it("rejects an undecodable attestation at the verify stage", async () => {
    sdkState.startAttestation.mockResolvedValueOnce(
      makeRaw({ data: JSON.stringify({ unexpected: true }) }),
    );
    const error = await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "verify",
        message: /could not be decoded/,
        hint: /response fields/,
      },
    );
    expect(error.report).toBeUndefined();
    expect(apiState.verify).not.toHaveBeenCalled();
  });

  it("surfaces server verification API errors at the verify stage", async () => {
    apiState.verify.mockRejectedValueOnce(new ApiError("Verification engine offline", 500));
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      { stage: "verify", message: /Verification engine offline/ },
    );
  });

  it("wraps non-ApiError verification failures", async () => {
    apiState.verify.mockRejectedValueOnce("stringy failure");
    await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      { stage: "verify", message: /Something went wrong/ },
    );
  });

  it("fails the flow when verification rejects the attestation, attaching the report", async () => {
    const rejected: VerificationReport = {
      valid: false,
      mode: "primus",
      template: "github",
      checks: [{ id: "issuer", label: "Attestor signature", ok: false, detail: "bad" }],
      trustLabel: "Primus proof rejected",
      trustNote: "Failed.",
      verifiedAt: NOW,
    };
    apiState.verify.mockResolvedValueOnce(rejected);

    const error = await expectLiveError(
      mintLivePrimusProof({ status: makeStatus(), template: "github", recipient: RECIPIENT }),
      {
        stage: "verify",
        message: /verification rejected it/,
        hint: /failed checks/,
      },
    );
    expect(error.report).toBe(rejected);
  });
});
