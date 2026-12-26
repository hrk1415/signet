import type {
  ClaimValue,
  LevelInfo,
  PrimusEnv,
  PrimusRawAttestation,
  PrimusStatus,
  ProofEnvelope,
  ProofMode,
  ProofSource,
  TamperKind,
  TemplateSlug,
  VerificationCheck,
  VerificationReport,
} from "./types";
import {
  DEMO_ATTESTOR_ADDRESS,
  DEMO_ISSUER_NAME,
  PRIMUS_ATTESTORS,
  PRIMUS_ISSUER_NAME,
  canonicalize,
  decodeBase64Url,
  demoSigningPayload,
  encodeBase64Url,
  hashCanonical,
  isValidAddress,
  normalizeAddress,
  randomCredentialId,
  recoverDemoSigner,
  sameAddress,
  shortAddress,
  signWithDemoAttestor,
} from "./crypto";
import {
  DAY_MS,
  DEFAULT_VALIDITY_DAYS,
  MAX_LIFETIME_DAYS,
  PUBLIC_X_TEMPLATE_ID,
  TEMPLATES,
  TEMPLATE_SLUGS,
  computeLevel,
  demoTemplateId,
  getPrimaryClaimKey,
  isTemplateSlug,
  isValidGitHubLogin,
  isValidHackerNewsId,
  isValidLevel,
  isValidXHandle,
  yearsSince,
} from "./templates";
import { formatDate } from "./format";

const CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_LIFETIME_MS = MAX_LIFETIME_DAYS * DAY_MS;
export const MAX_PROOF_TOKEN_LENGTH = 400_000;

const HEX_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HEX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const HEX_SIG_RE = /^0x[0-9a-fA-F]{130}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClaimValue(value: unknown): value is ClaimValue {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function resolveValidityDays(value: number | undefined): number {
  const days = value ?? DEFAULT_VALIDITY_DAYS;
  if (!Number.isFinite(days)) return DEFAULT_VALIDITY_DAYS;
  return Math.min(MAX_LIFETIME_DAYS, Math.max(1, Math.round(days)));
}

/* -------------------------------------------------------------------------- */
/* Structure                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Returns null when the envelope is structurally sound, otherwise a
 * human-readable description of the first problem found.
 */
export function validateEnvelopeStructure(input: unknown): string | null {
  if (!isRecord(input)) return "Proof must be a JSON object.";
  if (input.v !== 1) return "Unsupported proof version (expected v: 1).";
  if (typeof input.id !== "string" || input.id.length === 0 || input.id.length > 64)
    return "Proof id is missing or invalid.";
  if (input.mode !== "demo" && input.mode !== "primus")
    return 'Proof mode must be either "demo" or "primus".';
  if (!isTemplateSlug(input.template)) return "Unknown credential template.";
  if (
    typeof input.templateId !== "string" ||
    input.templateId.length === 0 ||
    input.templateId.length > 200
  )
    return "Template id is missing or invalid.";
  if (
    typeof input.templateName !== "string" ||
    input.templateName.length === 0 ||
    input.templateName.length > 120
  )
    return "Template name is missing.";
  if (!isRecord(input.source)) return "Source block is missing.";
  if (
    typeof input.source.url !== "string" ||
    input.source.url.length > 2048 ||
    !/^https:\/\//i.test(input.source.url)
  )
    return "Source URL must be an https:// URL.";
  if (
    typeof input.source.method !== "string" ||
    input.source.method.length === 0 ||
    input.source.method.length > 16
  )
    return "Source method is missing.";
  if (typeof input.source.label !== "string" || input.source.label.length > 200)
    return "Source label is missing.";
  if (typeof input.recipient !== "string" || !HEX_ADDRESS_RE.test(input.recipient))
    return "Recipient is not a valid EVM address.";
  if (!isValidAddress(input.recipient)) return "Recipient is not a valid EVM address.";
  if (!isRecord(input.claims)) return "Claims block is missing.";
  const claimEntries = Object.entries(input.claims);
  if (claimEntries.length === 0) return "No revealed claims were found.";
  if (claimEntries.length > 16) return "Too many claims in this proof.";
  for (const [key, value] of claimEntries) {
    if (key.length > 64) return "A claim key is unreasonably long.";
    if (!isClaimValue(value)) return `Claim "${key}" has an unsupported value type.`;
  }
  if (!isRecord(input.level)) return "Tier is missing.";
  if (!Number.isInteger(input.level.tier)) return "Tier index must be an integer.";
  if (
    typeof input.level.label !== "string" ||
    input.level.label.length === 0 ||
    input.level.label.length > 80
  )
    return "Tier label is missing.";
  if (
    typeof input.issuedAt !== "number" ||
    !Number.isFinite(input.issuedAt) ||
    input.issuedAt <= 0
  )
    return "Issue time is invalid.";
  if (
    typeof input.expiresAt !== "number" ||
    !Number.isFinite(input.expiresAt) ||
    input.expiresAt <= 0
  )
    return "Expiry time is invalid.";
  if (typeof input.attestor !== "string" || !HEX_ADDRESS_RE.test(input.attestor))
    return "Attestor is not a valid EVM address.";
  if (!isValidAddress(input.attestor)) return "Attestor is not a valid EVM address.";
  if (
    typeof input.issuerName !== "string" ||
    input.issuerName.length === 0 ||
    input.issuerName.length > 120
  )
    return "Issuer name is missing.";

  if (input.mode === "demo") {
    if (typeof input.signature !== "string" || !HEX_SIG_RE.test(input.signature))
      return "Demo proof is missing a valid attestor signature.";
    if (typeof input.evidenceHash !== "string" || !HEX_HASH_RE.test(input.evidenceHash))
      return "Demo proof is missing a valid evidence digest.";
    if (input.raw !== undefined) return "Demo proof must not carry a raw Primus block.";
  } else {
    if (!isRecord(input.raw)) return "Live proof is missing its raw Primus attestation.";
    if (input.signature !== undefined)
      return "Live proof must not carry a demo signature.";
  }
  return null;
}

export function isProofEnvelopeLike(value: unknown): value is ProofEnvelope {
  return validateEnvelopeStructure(value) === null;
}

/* -------------------------------------------------------------------------- */
/* Demo proofs                                                                 */
/* -------------------------------------------------------------------------- */

export interface DemoProofInput {
  template: TemplateSlug;
  /** Every claim from the source (including ones that will be hidden). */
  fullClaims: Record<string, ClaimValue>;
  /** Optional claim keys to reveal. Omit to reveal everything available. */
  revealKeys?: string[];
  source?: ProofSource;
  /** Raw fetched snapshot; only its digest is stored in the credential. */
  snapshot?: unknown;
  now?: number;
  validityDays?: number;
}

/**
 * Builds and signs a local demo attestation. The signature is produced by the
 * publicly known demo attestor key, so this exercises the full flow and real
 * tamper detection, but carries no real-world trust.
 */
export async function createDemoProof(
  recipientInput: string,
  input: DemoProofInput,
): Promise<ProofEnvelope> {
  const recipient = normalizeAddress(recipientInput);
  if (!recipient) throw new Error("A valid recipient address is required to seal a credential.");

  const templateDef = TEMPLATES[input.template];
  if (!templateDef) throw new Error("Unknown credential template.");

  const now = input.now ?? Date.now();
  const primaryKey = getPrimaryClaimKey(input.template);
  const primaryValue = input.fullClaims[primaryKey];
  if (typeof primaryValue !== "string" || primaryValue.length === 0) {
    throw new Error(`Cannot seal a ${templateDef.name} proof without its primary claim.`);
  }
  const handleError = templateDef.validateHandle(primaryValue);
  if (handleError) throw new Error(handleError);

  const claims: Record<string, ClaimValue> = {};
  for (const spec of templateDef.claims) {
    const value = input.fullClaims[spec.key];
    if (value === undefined) continue;
    if (spec.primary) {
      claims[spec.key] = value;
      continue;
    }
    if (input.revealKeys === undefined || input.revealKeys.includes(spec.key)) {
      claims[spec.key] = value;
    }
  }

  const source: ProofSource = input.source ?? {
    url: templateDef.sourceUrl(primaryValue),
    method: "GET",
    label: templateDef.sourceLabel,
  };
  const evidenceHash = hashCanonical({
    template: input.template,
    handle: primaryValue,
    fetchedAt: now,
    snapshot: input.snapshot ?? input.fullClaims,
  });
  const validityDays = resolveValidityDays(input.validityDays);

  const unsigned: ProofEnvelope = {
    v: 1,
    id: randomCredentialId(),
    mode: "demo",
    template: input.template,
    templateId: demoTemplateId(input.template),
    templateName: templateDef.name,
    source,
    recipient,
    claims,
    level: computeLevel(input.template, input.fullClaims),
    issuedAt: now,
    expiresAt: now + validityDays * DAY_MS,
    attestor: DEMO_ATTESTOR_ADDRESS,
    issuerName: DEMO_ISSUER_NAME,
    evidenceHash,
  };

  const signature = await signWithDemoAttestor(demoSigningPayload(unsigned));
  return { ...unsigned, signature };
}

export function sampleProofInput(slug: TemplateSlug, now = Date.now()): DemoProofInput {
  if (slug === "x") {
    return {
      template: "x",
      fullClaims: { screen_name: "primus_labs" },
      snapshot: { note: "Sample X credential", screen_name: "primus_labs" },
      now,
    };
  }
  if (slug === "github") {
    return {
      template: "github",
      fullClaims: {
        login: "torvalds",
        followers: 254_900,
        public_repos: 12,
        account_age_years: 15.3,
      },
      snapshot: {
        login: "torvalds",
        name: "Linus Torvalds",
        followers: 254_900,
        public_repos: 12,
        created_at: "2011-09-03T15:26:22Z",
      },
      now,
    };
  }
  return {
    template: "hackernews",
    fullClaims: { id: "pg", karma: 157_316, account_age_years: 19.4 },
    snapshot: { id: "pg", karma: 157_316, created: 1160418092 },
    now,
  };
}

export async function createSampleProof(
  slug: TemplateSlug,
  recipient: string,
  now = Date.now(),
): Promise<ProofEnvelope> {
  return createDemoProof(recipient, sampleProofInput(slug, now));
}

export async function createSampleProofs(
  recipient: string,
  now = Date.now(),
): Promise<ProofEnvelope[]> {
  const proofs: ProofEnvelope[] = [];
  for (const slug of TEMPLATE_SLUGS) {
    proofs.push(await createSampleProof(slug, recipient, now - proofs.length * 60_000));
  }
  return proofs;
}

/* -------------------------------------------------------------------------- */
/* Live Primus proofs                                                          */
/* -------------------------------------------------------------------------- */

export interface ParsedPrimus {
  claims: Record<string, ClaimValue>;
  sourceUrl: string;
  method: string;
  timestamp: number;
  recipient: string;
  attestor: string;
}

const KNOWN_KEYS: Record<TemplateSlug, string[]> = {
  x: ["screen_name", "screenName", "handle"],
  github: [
    "login",
    "username",
    "followers",
    "public_repos",
    "publicRepos",
    "account_age_years",
    "accountAgeYears",
  ],
  hackernews: ["id", "username", "karma", "account_age_years", "accountAgeYears"],
};

function pickString(data: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function pickNumber(data: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value.replace(/,/g, "").trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function unwrapData(
  root: Record<string, unknown>,
  template: TemplateSlug,
): Record<string, unknown> {
  const keys = KNOWN_KEYS[template];
  if (keys.some((key) => key in root)) return root;
  const values = Object.values(root);
  if (values.length === 1 && isRecord(values[0])) {
    const inner = values[0];
    if (keys.some((key) => key in inner)) return inner;
  }
  return root;
}

/**
 * Extracts claims and signed metadata from a raw Primus attestation.
 * Returns null when the payload cannot be decoded for the given template.
 */
export function parsePrimusRaw(
  raw: PrimusRawAttestation,
  template: TemplateSlug,
  env: PrimusEnv = "production",
): ParsedPrimus | null {
  try {
    if (!raw || typeof raw !== "object") return null;
    const request = Array.isArray(raw.request) ? raw.request[0] : raw.request;
    if (!request || typeof request.url !== "string" || request.url.length === 0) return null;
    const sourceUrl = request.url;
    const method =
      typeof request.method === "string" && request.method.trim() !== ""
        ? request.method.trim().toUpperCase()
        : "GET";

    let parsedData: unknown;
    if (typeof raw.data === "string") {
      parsedData = JSON.parse(raw.data);
    } else {
      parsedData = raw.data;
    }
    if (!isRecord(parsedData)) return null;
    const data = unwrapData(parsedData, template);

    let timestamp = Number(raw.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
    if (timestamp < 1e12) timestamp = Math.round(timestamp * 1000);

    const claims: Record<string, ClaimValue> = {};
    if (template === "x") {
      const screenName = pickString(data, ["screen_name", "screenName", "handle"]);
      if (!screenName) return null;
      claims.screen_name = screenName.replace(/^@+/, "");
    } else if (template === "github") {
      const login = pickString(data, ["login", "username"]);
      if (!login) return null;
      claims.login = login.replace(/^@+/, "");
      const followers = pickNumber(data, ["followers"]);
      const repos = pickNumber(data, ["public_repos", "publicRepos"]);
      let age = pickNumber(data, ["account_age_years", "accountAgeYears"]);
      if (
        age === null &&
        typeof data.created_at === "string" &&
        Number.isFinite(Date.parse(data.created_at))
      ) {
        // A custom template may attest GitHub's raw `created_at`; derive the
        // account age at attestation time so the tier stays computable.
        age = yearsSince(data.created_at, timestamp);
      }
      if (followers !== null) claims.followers = followers;
      if (repos !== null) claims.public_repos = repos;
      if (age !== null) claims.account_age_years = age;
    } else {
      const id = pickString(data, ["id", "username"]);
      if (!id) return null;
      claims.id = id;
      const karma = pickNumber(data, ["karma"]);
      let age = pickNumber(data, ["account_age_years", "accountAgeYears"]);
      if (age === null) {
        const created = pickNumber(data, ["created"]);
        if (created !== null && created > 0) {
          // HN's `created` is Unix seconds; convert for the tier calculation.
          const createdMs = created < 1e12 ? created * 1000 : created;
          age = yearsSince(createdMs, timestamp);
        }
      }
      if (karma !== null) claims.karma = karma;
      if (age !== null) claims.account_age_years = age;
    }

    if (typeof raw.recipient !== "string" || raw.recipient.length === 0) return null;
    const recipient = raw.recipient.trim();

    return {
      claims,
      sourceUrl,
      method,
      timestamp,
      recipient,
      // The trusted Primus attestor for the active environment. The raw
      // `attestors` array is informational; verification trusts this address.
      attestor: PRIMUS_ATTESTORS[env],
    };
  } catch {
    return null;
  }
}

export interface BuildPrimusInput {
  raw: PrimusRawAttestation;
  template: TemplateSlug;
  templateId: string;
  env?: PrimusEnv;
  validityDays?: number;
}

export function buildPrimusEnvelope(input: BuildPrimusInput): ProofEnvelope {
  const env = input.env ?? "production";
  const parsed = parsePrimusRaw(input.raw, input.template, env);
  if (!parsed) {
    throw new Error("The Primus attestation payload could not be decoded for this template.");
  }
  if (!normalizeAddress(parsed.recipient)) {
    throw new Error("The Primus attestation does not carry a valid recipient address.");
  }
  const templateDef = TEMPLATES[input.template];
  const validityDays = resolveValidityDays(input.validityDays);
  return {
    v: 1,
    id: randomCredentialId(),
    mode: "primus",
    template: input.template,
    templateId: input.templateId,
    templateName: templateDef.name,
    source: {
      url: parsed.sourceUrl,
      method: parsed.method,
      label: templateDef.sourceLabel,
    },
    recipient: parsed.recipient,
    claims: parsed.claims,
    level: computeLevel(input.template, parsed.claims),
    issuedAt: parsed.timestamp,
    expiresAt: parsed.timestamp + validityDays * DAY_MS,
    attestor: parsed.attestor,
    issuerName: PRIMUS_ISSUER_NAME,
    raw: input.raw,
  };
}

/* -------------------------------------------------------------------------- */
/* Verification                                                                */
/* -------------------------------------------------------------------------- */

export interface VerifyOptions {
  now?: number;
  /** Server status lets verification cross-check live template allowlists. */
  status?: PrimusStatus | null;
}

async function verifyPrimusSignature(
  raw: PrimusRawAttestation,
  env: PrimusEnv,
): Promise<{ ok: boolean; detail: string }> {
  if (!Array.isArray(raw.signatures) || raw.signatures.length === 0) {
    return { ok: false, detail: "Attestation carries no attestor signature." };
  }
  try {
    const sdk = await import("@primuslabs/zktls-js-sdk");
    const verifier = new sdk.PrimusZKTLS();
    if (env !== "production") {
      // The SDK exposes the verifier address only as a private field; point it
      // at the development attestor before calling its official verifier.
      (verifier as unknown as { _padoAddress: string })._padoAddress = PRIMUS_ATTESTORS[env];
    }
    const ok = verifier.verifyAttestation(raw as never);
    return ok
      ? { ok: true, detail: `Primus SDK recovered the ${env} attestor ${shortAddress(PRIMUS_ATTESTORS[env])}.` }
      : {
          ok: false,
          detail: "Signature does not recover to a trusted Primus attestor.",
        };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return {
      ok: false,
      detail: `Primus SDK could not verify this attestation: ${message}`,
    };
  }
}

function validateClaims(
  template: TemplateSlug,
  claims: Record<string, ClaimValue>,
): { ok: boolean; detail: string } {
  const templateDef = TEMPLATES[template];
  const allowed = new Set(templateDef.claims.map((spec) => spec.key));
  for (const key of Object.keys(claims)) {
    if (!allowed.has(key)) {
      return { ok: false, detail: `Unexpected claim "${key}" for this template.` };
    }
  }

  for (const spec of templateDef.claims) {
    const value = claims[spec.key];
    if (value === undefined) {
      if (spec.primary) {
        return { ok: false, detail: `Missing required claim "${spec.key}".` };
      }
      continue;
    }
    if (spec.kind === "text") {
      if (typeof value !== "string" || value.length === 0) {
        return { ok: false, detail: `Claim "${spec.key}" must be a non-empty string.` };
      }
      if (value.length > 200) {
        return { ok: false, detail: `Claim "${spec.key}" is unreasonably long.` };
      }
      if (spec.primary) {
        if (template === "github" && !isValidGitHubLogin(value))
          return { ok: false, detail: "GitHub username is not valid." };
        if (template === "x" && !isValidXHandle(value))
          return { ok: false, detail: "X handle is not valid." };
        if (template === "hackernews" && !isValidHackerNewsId(value))
          return { ok: false, detail: "Hacker News username is not valid." };
      }
    } else if (spec.kind === "count") {
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 1_000_000_000
      ) {
        return {
          ok: false,
          detail: `Claim "${spec.key}" must be a whole number between 0 and 1,000,000,000.`,
        };
      }
    } else if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 80
    ) {
      return {
        ok: false,
        detail: `Claim "${spec.key}" must be a number of years between 0 and 80.`,
      };
    }
  }

  const revealed = Object.keys(claims).length;
  return {
    ok: true,
    detail: `${revealed} revealed claim${revealed === 1 ? "" : "s"} passed validation.`,
  };
}

export async function verifyProof(
  input: unknown,
  options: VerifyOptions = {},
): Promise<VerificationReport> {
  const now = options.now ?? Date.now();
  const mode: ProofMode | "unknown" =
    isRecord(input) && (input.mode === "demo" || input.mode === "primus")
      ? input.mode
      : "unknown";

  const structureError = validateEnvelopeStructure(input);
  if (structureError) {
    return {
      valid: false,
      mode,
      template:
        isRecord(input) && isTemplateSlug(input.template) ? input.template : undefined,
      checks: [{ id: "structure", label: "Envelope structure", ok: false, detail: structureError }],
      trustLabel: "Unreadable proof",
      trustNote:
        "The proof is malformed or missing required fields, so no signature verification was attempted.",
      verifiedAt: now,
    };
  }

  const envelope = input as ProofEnvelope;
  const templateDef = TEMPLATES[envelope.template];
  const env: PrimusEnv = options.status?.env ?? "production";
  const checks: VerificationCheck[] = [];
  const push = (id: string, label: string, ok: boolean, detail: string) => {
    checks.push({ id, label, ok, detail });
  };

  push(
    "structure",
    "Envelope structure",
    true,
    "All required fields are present and correctly typed.",
  );

  /* ------------------------------- issuer ------------------------------- */
  if (envelope.mode === "demo") {
    const trustedIssuer = sameAddress(envelope.attestor, DEMO_ATTESTOR_ADDRESS);
    const payload = demoSigningPayload(envelope);
    const recovered = recoverDemoSigner(payload, envelope.signature ?? "");
    const signatureOk = recovered !== null && sameAddress(recovered, DEMO_ATTESTOR_ADDRESS);
    if (!trustedIssuer) {
      push(
        "issuer",
        "Attestor signature",
        false,
        `Unknown issuer ${shortAddress(envelope.attestor)}. Demo mode only trusts the local simulator attestor.`,
      );
    } else if (!signatureOk) {
      push(
        "issuer",
        "Attestor signature",
        false,
        "Signature does not recover to the trusted demo attestor — at least one signed field was changed.",
      );
    } else {
      push(
        "issuer",
        "Attestor signature",
        true,
        `Signed by the demo attestor ${shortAddress(DEMO_ATTESTOR_ADDRESS)}.`,
      );
    }
  } else {
    const issuer = await verifyPrimusSignature(envelope.raw as PrimusRawAttestation, env);
    push("issuer", "Attestor signature", issuer.ok, issuer.detail);
  }

  /* ------------------------------ template ------------------------------ */
  if (envelope.mode === "demo") {
    const expected = demoTemplateId(envelope.template);
    const ok = envelope.templateId === expected;
    push(
      "template",
      "Template allowlist",
      ok,
      ok
        ? `Demo template "${expected}" is recognized.`
        : `Template id "${envelope.templateId}" is not the registered demo template "${expected}".`,
    );
  } else {
    const liveStatus =
      options.status && options.status.configured ? options.status : null;
    if (liveStatus) {
      const expected = liveStatus.templates[envelope.template];
      if (!expected) {
        push(
          "template",
          "Template allowlist",
          false,
          `No live Primus template for "${templateDef.name}" is enabled on this server.`,
        );
      } else {
        const ok = envelope.templateId === expected;
        push(
          "template",
          "Template allowlist",
          ok,
          ok
            ? `Template id matches the server's live allowlist for ${templateDef.name}.`
            : `Template id "${envelope.templateId}" does not match the server allowlist.`,
        );
      }
    } else if (envelope.template === "x") {
      const ok = envelope.templateId === PUBLIC_X_TEMPLATE_ID;
      push(
        "template",
        "Template allowlist",
        ok,
        ok
          ? "Template id matches Primus' public X Account Ownership template."
          : "Template id does not match Primus' public X Account Ownership template.",
      );
    } else {
      const ok = envelope.templateId.length >= 8;
      push(
        "template",
        "Template allowlist",
        ok,
        ok
          ? "Template id is present and bound to the signed request. Connect the signing server to cross-check custom templates."
          : "Template id is too short to be a Primus template id.",
      );
    }
  }

  /* ------------------------------ binding ------------------------------- */
  let parsedClaims: Record<string, ClaimValue> | null = null;
  if (envelope.mode === "demo") {
    const primaryKey = getPrimaryClaimKey(envelope.template);
    const primary = String(envelope.claims[primaryKey] ?? "");
    const expectedUrl = templateDef.sourceUrl(primary);
    const issues: string[] = [];
    if (envelope.source.url !== expectedUrl || !templateDef.sourcePattern.test(envelope.source.url))
      issues.push("source URL does not match the data source expected for this template and handle");
    if (envelope.source.method.toUpperCase() !== "GET")
      issues.push("source method is not GET");
    if (!HEX_HASH_RE.test(envelope.evidenceHash ?? ""))
      issues.push("evidence digest is missing or malformed");
    const ok = issues.length === 0;
    push(
      "binding",
      "Recipient & data binding",
      ok,
      ok
        ? "Recipient, source URL and evidence digest are bound to this credential."
        : `Binding failed: ${issues.join("; ")}.`,
    );
  } else {
    const parsed = parsePrimusRaw(envelope.raw as PrimusRawAttestation, envelope.template, env);
    if (!parsed) {
      push(
        "binding",
        "Recipient & data binding",
        false,
        "The signed attestation payload could not be decoded for this template.",
      );
    } else {
      parsedClaims = parsed.claims;
      const issues: string[] = [];
      if (!sameAddress(parsed.recipient, envelope.recipient))
        issues.push("recipient differs from the signed attestation");
      if (parsed.sourceUrl !== envelope.source.url)
        issues.push("source URL differs from the signed request");
      if (!templateDef.sourcePattern.test(parsed.sourceUrl))
        issues.push("signed request URL is not the expected data source");
      if (canonicalize(parsed.claims) !== canonicalize(envelope.claims))
        issues.push("revealed claims differ from the signed payload");
      if (Math.abs(parsed.timestamp - envelope.issuedAt) > 1)
        issues.push("issue time differs from the signed timestamp");
      if (!sameAddress(parsed.attestor, envelope.attestor))
        issues.push("attestor differs from the trusted Primus attestor");
      const ok = issues.length === 0;
      push(
        "binding",
        "Recipient & data binding",
        ok,
        ok
          ? "Recipient, source URL, timestamp and revealed claims match the Primus attestation."
          : `Binding failed: ${issues.join("; ")}.`,
      );
    }
  }

  /* ----------------------------- freshness ------------------------------ */
  let freshnessOk = true;
  let freshnessDetail = "";
  if (envelope.expiresAt <= now) {
    freshnessOk = false;
    freshnessDetail = `Credential expired on ${formatDate(envelope.expiresAt)}.`;
  } else if (envelope.issuedAt > now + CLOCK_SKEW_MS) {
    freshnessOk = false;
    freshnessDetail = "Issue time is in the future (more than 5 minutes of clock skew).";
  } else if (envelope.expiresAt <= envelope.issuedAt) {
    freshnessOk = false;
    freshnessDetail = "Expiry time must be after the issue time.";
  } else if (envelope.expiresAt - envelope.issuedAt > MAX_LIFETIME_MS + 1000) {
    freshnessOk = false;
    freshnessDetail = "Validity window exceeds the 365-day maximum policy.";
  } else {
    freshnessDetail = `Within its validity window until ${formatDate(envelope.expiresAt)}.`;
  }
  push("freshness", "Validity window", freshnessOk, freshnessDetail);

  /* ------------------------------ claims -------------------------------- */
  const claimsForValidation =
    envelope.mode === "primus" && parsedClaims ? parsedClaims : envelope.claims;
  const claimResult = validateClaims(envelope.template, claimsForValidation);
  let claimsOk = claimResult.ok;
  let claimsDetail = claimResult.detail;
  let displayLevel: LevelInfo = envelope.level;

  if (claimsOk) {
    if (envelope.mode === "primus") {
      const expectedLevel = computeLevel(envelope.template, claimsForValidation);
      if (
        envelope.level.tier !== expectedLevel.tier ||
        envelope.level.label !== expectedLevel.label
      ) {
        claimsOk = false;
        claimsDetail = `Stored tier "${envelope.level.label}" does not match the tier computed from the signed claims ("${expectedLevel.label}").`;
      } else {
        displayLevel = expectedLevel;
      }
    } else if (!isValidLevel(envelope.template, envelope.level)) {
      claimsOk = false;
      claimsDetail = `Tier "${String(envelope.level.label)}" is not a valid tier for ${templateDef.name}.`;
    } else {
      displayLevel = envelope.level;
    }
  }
  push("claims", "Claim constraints", claimsOk, claimsDetail);

  const valid = checks.every((check) => check.ok);

  let trustLabel: string;
  let trustNote: string;
  if (envelope.mode === "demo") {
    trustLabel = valid ? "Valid demo proof" : "Demo proof rejected";
    trustNote = valid
      ? "Sealed by Signet's local demo attestor to demonstrate the full flow. A demo proof is not a Primus zkTLS attestation and carries no real-world trust."
      : "At least one verification check failed. A demo proof only verifies while its signed contents are untouched.";
  } else {
    trustLabel = valid ? "Valid Primus proof" : "Primus proof rejected";
    trustNote = valid
      ? "The attestor signature was confirmed with the official Primus zkTLS SDK and every disclosed claim was matched against the signed attestation."
      : "The proof's signature, data binding, validity window or claims did not satisfy the verification policy.";
  }

  return {
    valid,
    mode: envelope.mode,
    template: envelope.template,
    checks,
    claims: claimsForValidation,
    level: displayLevel,
    trustLabel,
    trustNote,
    verifiedAt: now,
  };
}

/* -------------------------------------------------------------------------- */
/* Tamper lab                                                                  */
/* -------------------------------------------------------------------------- */

export function tamperEnvelope(input: ProofEnvelope, kind: TamperKind): ProofEnvelope {
  const clone = JSON.parse(JSON.stringify(input)) as ProofEnvelope;
  if (kind === "claim") {
    const primaryKey = getPrimaryClaimKey(clone.template);
    clone.claims[primaryKey] = "mallory";
  } else if (kind === "recipient") {
    clone.recipient = "0x000000000000000000000000000000000000dEaD";
  } else {
    clone.expiresAt = clone.expiresAt + 180 * DAY_MS;
  }
  return clone;
}

export function describeTamper(
  original: ProofEnvelope,
  tampered: ProofEnvelope,
  kind: TamperKind,
): string {
  if (kind === "claim") {
    const key = getPrimaryClaimKey(original.template);
    return `Changed "${key}" from "${String(original.claims[key])}" to "${String(tampered.claims[key])}".`;
  }
  if (kind === "recipient") {
    return `Replaced recipient ${shortAddress(original.recipient)} with ${shortAddress(tampered.recipient)}.`;
  }
  return `Extended expiry from ${formatDate(original.expiresAt)} to ${formatDate(tampered.expiresAt)}.`;
}

/* -------------------------------------------------------------------------- */
/* Sharing & parsing                                                           */
/* -------------------------------------------------------------------------- */

export function encodeProofToken(envelope: ProofEnvelope): string {
  return encodeBase64Url(JSON.stringify(envelope));
}

export function decodeProofToken(token: string): unknown | null {
  const compact = token.replace(/\s+/g, "");
  if (!compact || compact.length > MAX_PROOF_TOKEN_LENGTH) return null;
  const json = decodeBase64Url(compact);
  if (!json) return null;
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

export type ParsedProofText = { ok: true; value: unknown } | { ok: false; error: string };

function parseTokenOrJson(candidate: string): ParsedProofText {
  const text = candidate.trim();
  if (!text) return { ok: false, error: "Paste a proof JSON, share link or token." };
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      const value: unknown = JSON.parse(text);
      if (!isRecord(value)) {
        return { ok: false, error: "A proof must be a JSON object." };
      }
      return { ok: true, value };
    } catch {
      return { ok: false, error: "That isn't valid JSON. Check for missing quotes or commas." };
    }
  }
  const decoded = decodeProofToken(text);
  if (decoded !== null) return { ok: true, value: decoded };
  return {
    ok: false,
    error: "Couldn't read that as proof JSON, a share link or a Signet token.",
  };
}

/**
 * Accepts raw JSON, a share URL (`.../p/<token>`), a verify URL
 * (`...?proof=<token>`) or a bare base64url token.
 */
export function parseProofText(raw: string): ParsedProofText {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Paste a proof JSON, share link or token." };

  const looksLikeUrl = /^https?:\/\//i.test(text) || text.includes("/p/") || text.includes("proof=");
  if (looksLikeUrl) {
    try {
      const url = new URL(text, "https://signet.local");
      const pathMatch = url.pathname.match(/\/p\/([^/]+)\/?$/);
      if (pathMatch) {
        return parseTokenOrJson(decodeURIComponent(pathMatch[1]));
      }
      const param = url.searchParams.get("proof");
      if (param) return parseTokenOrJson(param);
      return {
        ok: false,
        error: "That link doesn't contain a Signet proof token.",
      };
    } catch {
      const match = text.match(/\/p\/([A-Za-z0-9_-]+)/);
      if (match) return parseTokenOrJson(match[1]);
      return { ok: false, error: "That doesn't look like a valid link." };
    }
  }

  return parseTokenOrJson(text);
}

/** Helper used by tests and UIs that need every template. */
export const ALL_TEMPLATES = TEMPLATE_SLUGS;
