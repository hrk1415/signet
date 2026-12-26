import { describe, expect, it } from "vitest";
import { getAddress } from "ethers";
import {
  MAX_PROOF_TOKEN_LENGTH,
  buildPrimusEnvelope,
  createDemoProof,
  createSampleProof,
  createSampleProofs,
  decodeProofToken,
  describeTamper,
  encodeProofToken,
  parseProofText,
  parsePrimusRaw,
  sampleProofInput,
  tamperEnvelope,
  validateEnvelopeStructure,
  verifyProof,
} from "../src/lib/proofs";
import {
  DEMO_ATTESTOR_ADDRESS,
  DEMO_ISSUER_NAME,
  PRIMUS_ATTESTORS,
  PRIMUS_EXTENSION_ID,
  encodeBase64Url,
} from "../src/lib/crypto";
import {
  DAY_MS,
  PUBLIC_X_TEMPLATE_ID,
  TEMPLATE_SLUGS,
  TEMPLATES,
  computeLevel,
  yearsSince,
} from "../src/lib/templates";
import type {
  ClaimValue,
  PrimusRawAttestation,
  PrimusRawRequest,
  PrimusStatus,
  ProofEnvelope,
  TemplateSlug,
  VerificationReport,
} from "../src/lib/types";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const RECIPIENT = "0x1111111111111111111111111111111111111111";
const OTHER_ADDRESS = "0x2222222222222222222222222222222222222222";
const FAKE_SIG = `0x${"ab".repeat(65)}`;

const GITHUB_CLAIMS: Record<string, ClaimValue> = {
  login: "torvalds",
  followers: 254_900,
  public_repos: 12,
  account_age_years: 15.3,
};

function check(report: VerificationReport, id: string) {
  const found = report.checks.find((item) => item.id === id);
  if (!found) throw new Error(`Missing verification check "${id}"`);
  return found;
}

function failedCheckIds(report: VerificationReport): string[] {
  return report.checks.filter((item) => !item.ok).map((item) => item.id);
}

async function githubProof(overrides: Partial<Parameters<typeof createDemoProof>[1]> = {}) {
  return createDemoProof(RECIPIENT, {
    template: "github",
    fullClaims: GITHUB_CLAIMS,
    snapshot: { login: "torvalds" },
    now: NOW,
    ...overrides,
  });
}

function liveStatus(overrides: Partial<PrimusStatus> = {}): PrimusStatus {
  return {
    configured: true,
    appId: "app_signet_test",
    templates: {
      x: PUBLIC_X_TEMPLATE_ID,
      github: "tpl-github-live",
      hackernews: "tpl-hn-live",
    },
    env: "production",
    extensionId: PRIMUS_EXTENSION_ID,
    sdkVersion: "0.3.16",
    serverTime: NOW,
    ...overrides,
  };
}

interface RawOverrides {
  recipient?: string;
  url?: string;
  method?: string;
  request?: PrimusRawRequest | PrimusRawRequest[];
  data?: unknown;
  timestamp?: number;
  signatures?: string[];
  rawData?: string;
}

function makeRaw(overrides: RawOverrides = {}): PrimusRawAttestation {
  return {
    recipient: overrides.recipient ?? RECIPIENT,
    request: overrides.request ?? {
      url: overrides.url ?? "https://api.github.com/users/octocat",
      header: "{}",
      method: overrides.method ?? "GET",
      body: "",
    },
    reponseResolve: [],
    data:
      overrides.rawData ??
      (typeof overrides.data === "string"
        ? JSON.stringify(overrides.data)
        : JSON.stringify(
            overrides.data ?? {
              login: "octocat",
              followers: 1200,
              public_repos: 56,
              account_age_years: 9.2,
            },
          )),
    attConditions: "",
    timestamp: overrides.timestamp ?? NOW - 60_000,
    additionParams: "",
    attestors: [{ attestorAddr: PRIMUS_ATTESTORS.production, url: "https://primuslabs.xyz" }],
    signatures: overrides.signatures ?? [FAKE_SIG],
  };
}

/* -------------------------------------------------------------------------- */
/* Demo proofs                                                                */
/* -------------------------------------------------------------------------- */

describe("createDemoProof", () => {
  it("creates a signed, valid demo proof for GitHub", async () => {
    const proof = await githubProof();
    expect(proof.v).toBe(1);
    expect(proof.mode).toBe("demo");
    expect(proof.id).toMatch(/^SGN-[0-9A-F]{5}-[0-9A-F]{5}$/);
    expect(proof.template).toBe("github");
    expect(proof.templateId).toBe("demo:github:v1");
    expect(proof.recipient).toBe(RECIPIENT);
    expect(proof.attestor).toBe(DEMO_ATTESTOR_ADDRESS);
    expect(proof.issuerName).toBe(DEMO_ISSUER_NAME);
    expect(proof.claims).toEqual(GITHUB_CLAIMS);
    expect(proof.level).toEqual({ tier: 4, label: "Fellow" });
    expect(proof.issuedAt).toBe(NOW);
    expect(proof.expiresAt).toBe(NOW + 30 * DAY_MS);
    expect(proof.source).toEqual({
      url: "https://api.github.com/users/torvalds",
      method: "GET",
      label: TEMPLATES.github.sourceLabel,
    });
    expect(proof.signature).toMatch(/^0x[0-9a-fA-F]{130}$/);
    expect(proof.evidenceHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(proof.raw).toBeUndefined();
    expect(validateEnvelopeStructure(proof)).toBeNull();

    const report = await verifyProof(proof, { now: NOW });
    expect(report.valid).toBe(true);
    expect(report.mode).toBe("demo");
    expect(report.template).toBe("github");
    expect(report.trustLabel).toBe("Valid demo proof");
    expect(report.trustNote).toMatch(/not a Primus zkTLS attestation/i);
    expect(report.checks.map((item) => item.id)).toEqual([
      "structure",
      "issuer",
      "template",
      "binding",
      "freshness",
      "claims",
    ]);
    expect(failedCheckIds(report)).toEqual([]);
    expect(report.claims).toEqual(GITHUB_CLAIMS);
    expect(report.level).toEqual({ tier: 4, label: "Fellow" });
  });

  it("normalizes the recipient to a checksummed address", async () => {
    const proof = await createDemoProof("0xabcdefabcdefabcdefabcdefabcdefabcdefabcd", {
      template: "x",
      fullClaims: { screen_name: "primus_labs" },
      now: NOW,
    });
    expect(proof.recipient).toBe(getAddress("0xabcdefabcdefabcdefabcdefabcdefabcdefabcd"));
  });

  it("rejects invalid recipients, unknown templates and missing primary claims", async () => {
    await expect(githubProof({ template: "github" })).resolves.toBeTruthy();
    await expect(
      createDemoProof("not-an-address", {
        template: "github",
        fullClaims: GITHUB_CLAIMS,
        now: NOW,
      }),
    ).rejects.toThrow(/valid recipient address/);
    await expect(
      createDemoProof(RECIPIENT, {
        template: "github",
        fullClaims: { followers: 10 },
        now: NOW,
      }),
    ).rejects.toThrow(/without its primary claim/);
    await expect(
      createDemoProof(RECIPIENT, {
        template: "github",
        fullClaims: { login: "not a valid login!" },
        now: NOW,
      }),
    ).rejects.toThrow(/doesn't look like a GitHub username/);
    await expect(
      createDemoProof(RECIPIENT, {
        template: "linkedin" as TemplateSlug,
        fullClaims: { login: "x" },
        now: NOW,
      }),
    ).rejects.toThrow(/Unknown credential template/);
  });

  it("reveals only chosen optional claims while keeping the tier computed from the full profile", async () => {
    const proof = await createDemoProof(RECIPIENT, {
      template: "github",
      fullClaims: GITHUB_CLAIMS,
      revealKeys: ["account_age_years"],
      snapshot: { login: "torvalds", followers: 254_900 },
      now: NOW,
    });
    expect(proof.claims).toEqual({ login: "torvalds", account_age_years: 15.3 });
    expect(proof.claims.followers).toBeUndefined();
    expect(proof.claims.public_repos).toBeUndefined();
    expect(proof.level).toEqual({ tier: 4, label: "Fellow" });

    const report = await verifyProof(proof, { now: NOW });
    expect(report.valid).toBe(true);
    expect(report.claims).toEqual({ login: "torvalds", account_age_years: 15.3 });
    expect(JSON.stringify(proof)).not.toContain("254900");
    expect(JSON.stringify(proof)).not.toContain("254,900");
  });

  it("can hide every optional claim, leaving only the primary claim", async () => {
    const proof = await createDemoProof(RECIPIENT, {
      template: "hackernews",
      fullClaims: { id: "pg", karma: 157_316, account_age_years: 19.4 },
      revealKeys: [],
      now: NOW,
    });
    expect(proof.claims).toEqual({ id: "pg" });
    expect(proof.level).toEqual({ tier: 4, label: "Veteran" });
    const report = await verifyProof(proof, { now: NOW });
    expect(report.valid).toBe(true);
  });

  it("clamps the validity window to the 365-day policy and supports custom windows", async () => {
    const long = await githubProof({ validityDays: 9_999 });
    expect(long.expiresAt - long.issuedAt).toBe(365 * DAY_MS);
    const short = await githubProof({ validityDays: 1 });
    expect(short.expiresAt - short.issuedAt).toBe(DAY_MS);
    const clampedLow = await githubProof({ validityDays: -5 });
    expect(clampedLow.expiresAt - clampedLow.issuedAt).toBe(DAY_MS);
  });
});

describe("demo proof tamper detection", () => {
  it("rejects a changed claim", async () => {
    const proof = await githubProof();
    const tampered = tamperEnvelope(proof, "claim");
    expect(tampered.claims.login).toBe("mallory");
    expect(tampered.signature).toBe(proof.signature);

    const report = await verifyProof(tampered, { now: NOW });
    expect(report.valid).toBe(false);
    expect(report.trustLabel).toBe("Demo proof rejected");
    expect(check(report, "issuer").ok).toBe(false);
    expect(check(report, "binding").ok).toBe(false);
    expect(check(report, "template").ok).toBe(true);
    expect(check(report, "freshness").ok).toBe(true);
    expect(failedCheckIds(report)).toEqual(["issuer", "binding"]);
  });

  it("rejects a changed recipient through the signature", async () => {
    const proof = await githubProof();
    const tampered = tamperEnvelope(proof, "recipient");
    expect(tampered.recipient).toBe("0x000000000000000000000000000000000000dEaD");
    const report = await verifyProof(tampered, { now: NOW });
    expect(report.valid).toBe(false);
    expect(check(report, "issuer").ok).toBe(false);
    expect(check(report, "binding").ok).toBe(true);
    expect(failedCheckIds(report)).toEqual(["issuer"]);
  });

  it("rejects an extended expiry", async () => {
    const proof = await githubProof();
    const tampered = tamperEnvelope(proof, "expiry");
    expect(tampered.expiresAt).toBe(proof.expiresAt + 180 * DAY_MS);
    const report = await verifyProof(tampered, { now: NOW });
    expect(report.valid).toBe(false);
    expect(check(report, "issuer").ok).toBe(false);
    expect(check(report, "freshness").ok).toBe(true);
    expect(failedCheckIds(report)).toEqual(["issuer"]);
  });

  it("describes what each tamper changed", async () => {
    const proof = await githubProof();
    expect(describeTamper(proof, tamperEnvelope(proof, "claim"), "claim")).toBe(
      'Changed "login" from "torvalds" to "mallory".',
    );
    expect(describeTamper(proof, tamperEnvelope(proof, "recipient"), "recipient")).toMatch(
      /Replaced recipient 0x1111…1111 with 0x0000…dEaD\./,
    );
    expect(describeTamper(proof, tamperEnvelope(proof, "expiry"), "expiry")).toMatch(
      /^Extended expiry from .* to .*\.$/,
    );
  });

  it("rejects a corrupted signature or an unknown issuer", async () => {
    const proof = await githubProof();
    const badSig = await verifyProof(
      { ...proof, signature: `0x${"00".repeat(65)}` },
      { now: NOW },
    );
    expect(badSig.valid).toBe(false);
    expect(check(badSig, "issuer").ok).toBe(false);

    const unknownIssuer = await verifyProof(
      { ...proof, attestor: OTHER_ADDRESS },
      { now: NOW },
    );
    expect(unknownIssuer.valid).toBe(false);
    expect(check(unknownIssuer, "issuer").detail).toMatch(/Unknown issuer/);
  });

  it("rejects a proof whose source URL does not match its handle", async () => {
    const proof = await githubProof();
    const report = await verifyProof(
      { ...proof, source: { ...proof.source, url: "https://api.github.com/users/mallory" } },
      { now: NOW },
    );
    expect(report.valid).toBe(false);
    expect(check(report, "issuer").ok).toBe(false);
    expect(check(report, "binding").ok).toBe(false);
    expect(check(report, "binding").detail).toMatch(/source URL does not match/);
  });

  it("rejects a source URL that is not https", async () => {
    const proof = await githubProof();
    const structural = validateEnvelopeStructure({
      ...proof,
      source: { ...proof.source, url: "http://api.github.com/users/torvalds" },
    });
    expect(structural).toMatch(/https:\/\//);
  });

  it("rejects a proof once it has expired", async () => {
    const proof = await githubProof();
    const report = await verifyProof(proof, { now: proof.expiresAt + 1 });
    expect(report.valid).toBe(false);
    expect(check(report, "freshness").ok).toBe(false);
    expect(check(report, "freshness").detail).toMatch(/expired/i);
    expect(check(report, "issuer").ok).toBe(true);
  });

  it("rejects a proof issued in the future beyond clock skew", async () => {
    const proof = await githubProof();
    const report = await verifyProof(proof, { now: NOW - 10 * 60 * 1000 });
    expect(report.valid).toBe(false);
    expect(check(report, "freshness").ok).toBe(false);
    expect(check(report, "freshness").detail).toMatch(/future/);
  });

  it("rejects a demo proof carrying the wrong template id", async () => {
    const proof = await githubProof();
    const report = await verifyProof(
      { ...proof, templateId: "demo:hackernews:v1" },
      { now: NOW },
    );
    expect(report.valid).toBe(false);
    expect(check(report, "template").ok).toBe(false);
    expect(check(report, "issuer").ok).toBe(false);
  });

  it("flags an invalid tier label in a structurally broken proof", async () => {
    const proof = await githubProof();
    const broken = await verifyProof(
      { ...proof, level: { tier: 9, label: "Galaxy Brain" } },
      { now: NOW },
    );
    expect(broken.valid).toBe(false);
    expect(check(broken, "claims").ok).toBe(false);
    expect(check(broken, "claims").detail).toMatch(/not a valid tier/);
    expect(check(broken, "issuer").ok).toBe(false);
  });
});

describe("sample proofs", () => {
  it("builds the three built-in sample credentials and they all verify", async () => {
    const proofs = await createSampleProofs(RECIPIENT, NOW);
    expect(proofs).toHaveLength(3);
    expect(proofs.map((proof) => proof.template)).toEqual(TEMPLATE_SLUGS);

    const bySlug = Object.fromEntries(proofs.map((proof) => [proof.template, proof])) as Record<
      TemplateSlug,
      ProofEnvelope
    >;
    expect(bySlug.x.claims).toEqual({ screen_name: "primus_labs" });
    expect(bySlug.x.level).toEqual({ tier: 1, label: "Verified Handle" });
    expect(bySlug.github.claims).toEqual(GITHUB_CLAIMS);
    expect(bySlug.github.level).toEqual({ tier: 4, label: "Fellow" });
    expect(bySlug.hackernews.claims).toEqual({
      id: "pg",
      karma: 157_316,
      account_age_years: 19.4,
    });
    expect(bySlug.hackernews.level).toEqual({ tier: 4, label: "Veteran" });

    for (const proof of proofs) {
      const report = await verifyProof(proof, { now: NOW });
      expect(report.valid).toBe(true);
      expect(report.mode).toBe("demo");
      expect(report.trustLabel).toBe("Valid demo proof");
    }
  });

  it("spaces sample issue times one minute apart", async () => {
    const proofs = await createSampleProofs(RECIPIENT, NOW);
    expect(proofs.map((proof) => proof.issuedAt)).toEqual([NOW, NOW - 60_000, NOW - 120_000]);
  });

  it("creates one sample for a requested template", async () => {
    const proof = await createSampleProof("github", RECIPIENT, NOW);
    expect(proof.template).toBe("github");
    expect(proof.claims.login).toBe("torvalds");
    expect(sampleProofInput("hackernews", NOW).fullClaims.karma).toBe(157_316);
  });
});

describe("envelope structure validation", () => {
  it("explains why malformed inputs are rejected", async () => {
    const proof = await githubProof();
    expect(validateEnvelopeStructure(null)).toMatch(/must be a JSON object/);
    expect(validateEnvelopeStructure([])).toMatch(/must be a JSON object/);
    expect(validateEnvelopeStructure({ ...proof, v: 2 })).toMatch(/Unsupported proof version/);
    expect(validateEnvelopeStructure({ ...proof, id: "" })).toMatch(/Proof id/);
    expect(validateEnvelopeStructure({ ...proof, mode: "other" })).toMatch(/mode/);
    expect(validateEnvelopeStructure({ ...proof, template: "linkedin" })).toMatch(
      /Unknown credential template/,
    );
    expect(validateEnvelopeStructure({ ...proof, templateId: "" })).toMatch(/Template id/);
    expect(validateEnvelopeStructure({ ...proof, templateName: 7 })).toMatch(/Template name/);
    expect(validateEnvelopeStructure({ ...proof, source: null })).toMatch(/Source block/);
    expect(validateEnvelopeStructure({ ...proof, source: { ...proof.source, url: "ftp://x" } })).toMatch(
      /https:\/\//,
    );
    expect(validateEnvelopeStructure({ ...proof, source: { ...proof.source, method: "" } })).toMatch(
      /Source method/,
    );
    expect(validateEnvelopeStructure({ ...proof, recipient: "0x123" })).toMatch(/Recipient/);
    expect(validateEnvelopeStructure({ ...proof, claims: {} })).toMatch(/No revealed claims/);
    expect(validateEnvelopeStructure({ ...proof, claims: { login: { evil: true } } })).toMatch(
      /unsupported value type/,
    );
    expect(validateEnvelopeStructure({ ...proof, level: { tier: "4", label: "Fellow" } })).toMatch(
      /Tier index must be an integer/,
    );
    expect(validateEnvelopeStructure({ ...proof, level: { tier: 4, label: "" } })).toMatch(
      /Tier label/,
    );
    expect(validateEnvelopeStructure({ ...proof, issuedAt: -1 })).toMatch(/Issue time/);
    expect(validateEnvelopeStructure({ ...proof, expiresAt: "soon" })).toMatch(/Expiry time/);
    expect(validateEnvelopeStructure({ ...proof, attestor: "nope" })).toMatch(/Attestor/);
    expect(validateEnvelopeStructure({ ...proof, issuerName: "" })).toMatch(/Issuer name/);
    expect(validateEnvelopeStructure({ ...proof, signature: undefined })).toMatch(
      /missing a valid attestor signature/,
    );
    expect(validateEnvelopeStructure({ ...proof, evidenceHash: "0x1234" })).toMatch(
      /evidence digest/,
    );
    expect(validateEnvelopeStructure({ ...proof, raw: makeRaw() })).toMatch(
      /must not carry a raw Primus block/,
    );
  });

  it("requires live proofs to carry a raw attestation and no demo signature", async () => {
    const proof = await githubProof();
    const raw = makeRaw();
    const liveLike = { ...proof, mode: "primus", signature: undefined, evidenceHash: undefined, raw };
    expect(validateEnvelopeStructure(liveLike)).toBeNull();
    expect(
      validateEnvelopeStructure({ ...liveLike, raw: undefined }),
    ).toMatch(/missing its raw Primus attestation/);
    expect(
      validateEnvelopeStructure({ ...liveLike, signature: proof.signature }),
    ).toMatch(/must not carry a demo signature/);
  });

  it("reports a structure failure instead of throwing", async () => {
    const report = await verifyProof({ hello: "world" }, { now: NOW });
    expect(report.valid).toBe(false);
    expect(report.mode).toBe("unknown");
    expect(report.trustLabel).toBe("Unreadable proof");
    expect(report.checks).toHaveLength(1);
    expect(report.checks[0]).toMatchObject({ id: "structure", ok: false });
    expect(report.verifiedAt).toBe(NOW);

    const withKnownTemplate = await verifyProof(
      { v: 1, mode: "demo", template: "github" },
      { now: NOW },
    );
    expect(withKnownTemplate.mode).toBe("demo");
    expect(withKnownTemplate.template).toBe("github");
    expect(withKnownTemplate.checks[0].ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Share tokens & parsing                                                     */
/* -------------------------------------------------------------------------- */

describe("share tokens", () => {
  it("round-trips a proof through a URL-safe base64 token", async () => {
    const proof = await githubProof();
    const token = encodeProofToken(proof);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeProofToken(token)).toEqual(proof);
    expect(decodeProofToken(token.replace(/-/g, "+").replace(/_/g, "/"))).toEqual(proof);
  });

  it("handles unicode content in tokens", () => {
    const value = { message: "wax seal — 蜡封 🔏", nested: { list: [1, 2, 3] } };
    const token = encodeBase64Url(JSON.stringify(value));
    expect(decodeProofToken(token)).toEqual(value);
  });

  it("returns null for malformed or oversized tokens", async () => {
    expect(decodeProofToken("")).toBeNull();
    expect(decodeProofToken("!!!not-base64!!!")).toBeNull();
    expect(decodeProofToken(encodeBase64Url("not json"))).toBeNull();
    expect(decodeProofToken(encodeBase64Url("[1,2,3]"))).toEqual([1, 2, 3]);
    expect(decodeProofToken("a".repeat(MAX_PROOF_TOKEN_LENGTH + 1))).toBeNull();
  });

  it("parses raw JSON, share links, verify links and bare tokens", async () => {
    const proof = await githubProof();
    const token = encodeProofToken(proof);

    const inputs = [
      JSON.stringify(proof),
      `  ${JSON.stringify(proof, null, 2)}  `,
      token,
      `  ${token}\n`,
      `https://signet.example/p/${token}`,
      `http://localhost:5173/p/${token}`,
      `/p/${token}`,
      `https://signet.example/verify?proof=${token}`,
      `https://signet.example/share?proof=${token}&utm_source=x`,
      `https://signet.example/p/${token}/`,
    ];

    for (const input of inputs) {
      const parsed = parseProofText(input);
      expect(parsed.ok, `expected "${input.slice(0, 60)}" to parse`).toBe(true);
      if (parsed.ok) expect(parsed.value).toEqual(proof);
    }
  });

  it("returns helpful errors for unreadable input", () => {
    const badJson = parseProofText("{ nope");
    expect(badJson).toEqual({
      ok: false,
      error: "That isn't valid JSON. Check for missing quotes or commas.",
    });
    expect(parseProofText("")).toMatchObject({ ok: false });
    expect(parseProofText("   ")).toMatchObject({ ok: false });
    expect(parseProofText("[1,2,3]")).toEqual({
      ok: false,
      error: "A proof must be a JSON object.",
    });
    expect(parseProofText("hello world")).toEqual({
      ok: false,
      error: "Couldn't read that as proof JSON, a share link or a Signet token.",
    });
    expect(parseProofText("https://signet.example/verify")).toEqual({
      ok: false,
      error: "That link doesn't contain a Signet proof token.",
    });
    const garbageUrl = parseProofText("https://signet.example/p/!!!");
    expect(garbageUrl.ok).toBe(false);
  });

  it("extracts tokens from odd URLs via the /p/ fallback", () => {
    const token = encodeBase64Url(JSON.stringify({ v: 1, hello: "world" }));
    const parsed = parseProofText(`http://[broken/p/${token}`);
    expect(parsed).toEqual({ ok: true, value: { v: 1, hello: "world" } });
  });
});

/* -------------------------------------------------------------------------- */
/* Live Primus envelopes                                                      */
/* -------------------------------------------------------------------------- */

describe("parsePrimusRaw", () => {
  it("extracts GitHub claims, request metadata, recipient and trusted attestor", () => {
    const raw = makeRaw();
    const parsed = parsePrimusRaw(raw, "github");
    expect(parsed).toEqual({
      claims: {
        login: "octocat",
        followers: 1200,
        public_repos: 56,
        account_age_years: 9.2,
      },
      sourceUrl: "https://api.github.com/users/octocat",
      method: "GET",
      timestamp: NOW - 60_000,
      recipient: RECIPIENT,
      attestor: PRIMUS_ATTESTORS.production,
    });
  });

  it("accepts string numbers, camelCase keys and a wrapped payload", () => {
    const raw = makeRaw({
      data: {
        result: {
          login: "@octocat",
          followers: "1,234",
          publicRepos: "7",
          accountAgeYears: "3.5",
        },
      },
    });
    const parsed = parsePrimusRaw(raw, "github");
    expect(parsed?.claims).toEqual({
      login: "octocat",
      followers: 1234,
      public_repos: 7,
      account_age_years: 3.5,
    });
  });

  it("derives GitHub account age from created_at when a custom template omits it", () => {
    const raw = makeRaw({
      data: { login: "octocat", followers: 10, public_repos: 2, created_at: "2011-01-25T18:44:36Z" },
      timestamp: NOW,
    });
    const parsed = parsePrimusRaw(raw, "github", "production");
    expect(parsed?.claims.account_age_years).toBe(
      yearsSince("2011-01-25T18:44:36Z", NOW),
    );
    expect(parsed?.claims.login).toBe("octocat");
    expect(parsed?.claims.followers).toBe(10);
  });

  it("extracts Hacker News claims and derives account age from created seconds", () => {
    const createdAtSec = 1160418092;
    const raw = makeRaw({
      url: "https://hacker-news.firebaseio.com/v0/user/pg.json",
      data: { id: "pg", karma: 157316, created: createdAtSec, submitted: 123 },
    });
    const parsed = parsePrimusRaw(raw, "hackernews");
    expect(parsed?.claims.id).toBe("pg");
    expect(parsed?.claims.karma).toBe(157_316);
    expect(parsed?.claims.account_age_years).toBe(
      yearsSince(createdAtSec * 1000, NOW - 60_000),
    );
    expect(parsed?.sourceUrl).toBe("https://hacker-news.firebaseio.com/v0/user/pg.json");
  });

  it("extracts X screen names and strips a leading @", () => {
    const raw = makeRaw({
      url: "https://api.x.com/1.1/account/settings.json",
      data: { screenName: "@primus_labs" },
    });
    const parsed = parsePrimusRaw(raw, "x", "development");
    expect(parsed?.claims).toEqual({ screen_name: "primus_labs" });
    expect(parsed?.attestor).toBe(PRIMUS_ATTESTORS.development);
  });

  it("converts second-based timestamps to milliseconds", () => {
    const raw = makeRaw({ timestamp: Math.floor((NOW - 60_000) / 1000) });
    expect(parsePrimusRaw(raw, "github")?.timestamp).toBe(NOW - 60_000);
  });

  it("returns null for undecodable or incomplete attestations", () => {
    expect(parsePrimusRaw(null as never, "github")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ rawData: "{not json" }), "github")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ rawData: "[]" }), "github")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ data: { followers: 10 } }), "github")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ data: { karma: 10 } }), "hackernews")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ timestamp: 0 }), "github")).toBeNull();
    expect(parsePrimusRaw(makeRaw({ recipient: "" }), "github")).toBeNull();
    const noRequest = makeRaw();
    delete (noRequest as { request?: unknown }).request;
    expect(parsePrimusRaw(noRequest, "github")).toBeNull();
  });

  it("uses whichever request entry carries the URL when request is an array", () => {
    const raw = makeRaw();
    raw.request = [raw.request as PrimusRawRequest];
    const parsed = parsePrimusRaw(raw, "github");
    expect(parsed?.sourceUrl).toBe("https://api.github.com/users/octocat");
  });
});

describe("buildPrimusEnvelope", () => {
  it("builds a live envelope bound to the signed attestation", () => {
    const raw = makeRaw({
      data: { login: "octocat", followers: 300, public_repos: 12, account_age_years: 2.5 },
    });
    const envelope = buildPrimusEnvelope({
      raw,
      template: "github",
      templateId: "tpl-github-live",
    });
    expect(envelope.mode).toBe("primus");
    expect(envelope.template).toBe("github");
    expect(envelope.templateId).toBe("tpl-github-live");
    expect(envelope.recipient).toBe(RECIPIENT);
    expect(envelope.claims).toEqual({
      login: "octocat",
      followers: 300,
      public_repos: 12,
      account_age_years: 2.5,
    });
    expect(envelope.level).toEqual(computeLevel("github", envelope.claims));
    expect(envelope.level).toEqual({ tier: 3, label: "Maintainer" });
    expect(envelope.attestor).toBe(PRIMUS_ATTESTORS.production);
    expect(envelope.issuedAt).toBe(NOW - 60_000);
    expect(envelope.expiresAt).toBe(NOW - 60_000 + 30 * DAY_MS);
    expect(envelope.raw).toBe(raw);
    expect(envelope.signature).toBeUndefined();
    expect(validateEnvelopeStructure(envelope)).toBeNull();
  });

  it("uses the development attestor when env is development", () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw({
        url: "https://api.x.com/1.1/account/settings.json",
        data: { screen_name: "primus_labs" },
      }),
      template: "x",
      templateId: PUBLIC_X_TEMPLATE_ID,
      env: "development",
    });
    expect(envelope.attestor).toBe(PRIMUS_ATTESTORS.development);
    expect(envelope.level).toEqual({ tier: 1, label: "Verified Handle" });
  });

  it("rejects undecodable attestations or invalid recipients", () => {
    expect(() =>
      buildPrimusEnvelope({
        raw: makeRaw({ data: { followers: 10 } }),
        template: "github",
        templateId: "tpl",
      }),
    ).toThrow(/could not be decoded/);
    expect(() =>
      buildPrimusEnvelope({
        raw: makeRaw({ recipient: "not-an-address" }),
        template: "github",
        templateId: "tpl",
      }),
    ).toThrow(/valid recipient address/);
  });

  it("clamps validity days", () => {
    const raw = makeRaw();
    const envelope = buildPrimusEnvelope({
      raw,
      template: "github",
      templateId: "tpl",
      validityDays: 999,
    });
    expect(envelope.expiresAt - envelope.issuedAt).toBe(365 * DAY_MS);
  });
});

describe("verifyProof on live envelopes", () => {
  it("runs every check and defers signature trust to the official SDK", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(envelope, { now: NOW, status: liveStatus() });
    expect(report.mode).toBe("primus");
    expect(report.valid).toBe(false);
    expect(report.trustLabel).toBe("Primus proof rejected");
    expect(report.trustNote).toMatch(/signature, data binding, validity window or claims/);
    expect(check(report, "structure").ok).toBe(true);
    expect(check(report, "issuer").ok).toBe(false);
    expect(check(report, "template").ok).toBe(true);
    expect(check(report, "binding").ok).toBe(true);
    expect(check(report, "binding").detail).toMatch(/match the Primus attestation/);
    expect(check(report, "freshness").ok).toBe(true);
    expect(check(report, "claims").ok).toBe(true);
    expect(report.claims).toEqual(envelope.claims);
    expect(report.level).toEqual({ tier: 4, label: "Fellow" });
  });

  it("fails closed when the SDK cannot recover an attestor from the signature", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw({ signatures: ["0x" + "00".repeat(65)] }),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(envelope, { now: NOW, status: liveStatus() });
    expect(check(report, "issuer").ok).toBe(false);
    expect(report.valid).toBe(false);
  });

  it("detects a recipient swapped after the attestation was signed", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(
      { ...envelope, recipient: OTHER_ADDRESS },
      { now: NOW, status: liveStatus() },
    );
    expect(check(report, "binding").ok).toBe(false);
    expect(check(report, "binding").detail).toMatch(/recipient differs/);
  });

  it("detects claims altered after the attestation was signed", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(
      { ...envelope, claims: { ...envelope.claims, followers: 1 } },
      { now: NOW, status: liveStatus() },
    );
    expect(check(report, "binding").ok).toBe(false);
    expect(check(report, "binding").detail).toMatch(/revealed claims differ/);
    // Claims policy is evaluated against the signed payload, not the edited copy.
    expect(check(report, "claims").ok).toBe(true);
    expect(report.claims).toEqual(envelope.claims);
  });

  it("detects a changed source URL and an unexpected data source", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const swapped = await verifyProof(
      {
        ...envelope,
        source: {
          ...envelope.source,
          url: "https://api.github.com/users/mallory",
        },
      },
      { now: NOW, status: liveStatus() },
    );
    expect(check(swapped, "binding").ok).toBe(false);
    expect(check(swapped, "binding").detail).toMatch(/source URL differs/);

    const evil = await verifyProof(
      {
        ...envelope,
        source: { ...envelope.source, url: "https://evil.example/users/octocat" },
      },
      { now: NOW, status: liveStatus() },
    );
    expect(check(evil, "binding").ok).toBe(false);
    expect(check(evil, "binding").detail).toMatch(/source URL differs/);
  });

  it("detects an issue time or attestor that differs from the signed attestation", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const shiftedTime = await verifyProof(
      { ...envelope, issuedAt: envelope.issuedAt - 10_000 },
      { now: NOW, status: liveStatus() },
    );
    expect(check(shiftedTime, "binding").ok).toBe(false);
    expect(check(shiftedTime, "binding").detail).toMatch(/issue time differs/);

    const otherAttestor = await verifyProof(
      { ...envelope, attestor: OTHER_ADDRESS },
      { now: NOW, status: liveStatus() },
    );
    expect(check(otherAttestor, "binding").ok).toBe(false);
    expect(check(otherAttestor, "binding").detail).toMatch(/attestor differs/);
  });

  it("enforces the server's live template allowlist", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const wrongId = await verifyProof(
      { ...envelope, templateId: "tpl-some-other-template" },
      { now: NOW, status: liveStatus() },
    );
    expect(check(wrongId, "template").ok).toBe(false);
    expect(check(wrongId, "template").detail).toMatch(/does not match the server allowlist/);

    const notAllowed = await verifyProof(envelope, {
      now: NOW,
      status: liveStatus({ templates: { x: PUBLIC_X_TEMPLATE_ID, github: null, hackernews: null } }),
    });
    expect(check(notAllowed, "template").ok).toBe(false);
    expect(check(notAllowed, "template").detail).toMatch(/No live Primus template/);
  });

  it("falls back to the public X template id when the server is not configured", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw({
        url: "https://api.x.com/1.1/account/settings.json",
        data: { screen_name: "primus_labs" },
      }),
      template: "x",
      templateId: PUBLIC_X_TEMPLATE_ID,
    });
    const report = await verifyProof(envelope, {
      now: NOW,
      status: liveStatus({
        configured: false,
        appId: null,
        templates: { x: null, github: null, hackernews: null },
      }),
    });
    expect(check(report, "template").ok).toBe(true);
    expect(check(report, "template").detail).toMatch(/public X Account Ownership template/);

    const wrongId = await verifyProof(
      { ...envelope, templateId: "tpl-not-the-public-x-one" },
      {
        now: NOW,
        status: liveStatus({
          configured: false,
          appId: null,
          templates: { x: null, github: null, hackernews: null },
        }),
      },
    );
    expect(check(wrongId, "template").ok).toBe(false);
  });

  it("checks custom template ids for presence when unconfigured", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(envelope, { now: NOW, status: null });
    expect(check(report, "template").ok).toBe(true);
    expect(check(report, "template").detail).toMatch(/Template id is present/);
  });

  it("rejects an expired live proof", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(envelope, {
      now: envelope.expiresAt + 1,
      status: liveStatus(),
    });
    expect(check(report, "freshness").ok).toBe(false);
    expect(check(report, "issuer").ok).toBe(false);
    expect(report.valid).toBe(false);
  });

  it("fails binding when the raw payload can no longer be decoded", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(
      { ...envelope, raw: makeRaw({ data: { followers: 3 } }) },
      { now: NOW, status: liveStatus() },
    );
    expect(check(report, "binding").ok).toBe(false);
    expect(check(report, "binding").detail).toMatch(/could not be decoded/);
    // With no parsed claims, the envelope's own claims are checked instead.
    expect(check(report, "claims").ok).toBe(true);
    expect(report.valid).toBe(false);
  });

  it("rejects live claims that violate template constraints", async () => {
    const badRaw = makeRaw({
      data: { login: "octocat", followers: -5, public_repos: 1, account_age_years: 1 },
    });
    const envelope = buildPrimusEnvelope({
      raw: badRaw,
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(envelope, { now: NOW, status: liveStatus() });
    expect(check(report, "binding").ok).toBe(true);
    expect(check(report, "claims").ok).toBe(false);
    expect(check(report, "claims").detail).toMatch(/whole number between 0 and 1,000,000,000/);
  });

  it("rejects a stored tier that disagrees with the signed claims", async () => {
    const envelope = buildPrimusEnvelope({
      raw: makeRaw(),
      template: "github",
      templateId: "tpl-github-live",
    });
    const report = await verifyProof(
      { ...envelope, level: { tier: 1, label: "Contributor" } },
      { now: NOW, status: liveStatus() },
    );
    expect(check(report, "claims").ok).toBe(false);
    expect(check(report, "claims").detail).toMatch(/does not match the tier computed/);
  });
});
