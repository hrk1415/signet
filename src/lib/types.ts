export type TemplateSlug = "x" | "github" | "hackernews";

export type ProofMode = "demo" | "primus";

export type PrimusEnv = "production" | "development";

export type ClaimValue = string | number | boolean;

export interface ProofSource {
  url: string;
  method: string;
  label: string;
}

export interface LevelInfo {
  /** 1-based tier index. */
  tier: number;
  label: string;
}

export interface PrimusRawRequest {
  url: string;
  header?: string | Record<string, unknown>;
  method?: string;
  body?: string;
}

export interface PrimusRawAttestation {
  recipient: string;
  request: PrimusRawRequest | PrimusRawRequest[];
  reponseResolve?: Array<{ keyName?: string; parseType?: string; parsePath?: string }>;
  data: string | Record<string, unknown>;
  attConditions?: string;
  timestamp: number;
  additionParams?: string;
  attestors?: Array<{ attestorAddr?: string; url?: string }>;
  signatures?: string[];
  [key: string]: unknown;
}

export interface ProofEnvelope {
  v: 1;
  id: string;
  mode: ProofMode;
  template: TemplateSlug;
  templateId: string;
  templateName: string;
  source: ProofSource;
  recipient: string;
  claims: Record<string, ClaimValue>;
  level: LevelInfo;
  issuedAt: number;
  expiresAt: number;
  attestor: string;
  issuerName: string;
  /** Demo mode: keccak256 digest of the fetched source snapshot. */
  evidenceHash?: string;
  /** Demo mode: EIP-191 signature from the local simulator attestor. */
  signature?: string;
  /** Live mode: the untouched Primus zkTLS attestation. */
  raw?: PrimusRawAttestation;
}

export interface ClaimSpec {
  key: string;
  label: string;
  /** Primary claims are always revealed and identify the subject. */
  primary?: boolean;
  kind: "text" | "count" | "years";
  prefix?: string;
  hint?: string;
}

export interface DemoProfile {
  displayName?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  profileUrl?: string | null;
  meta?: Array<{ label: string; value: string }>;
  note?: string;
}

export interface DemoFetchResult {
  claims: Record<string, ClaimValue>;
  /** Optional claims the user may choose to hide before sealing. */
  optionalKeys: string[];
  /** All claims (including optional ones) used to compute the tier. */
  fullClaims: Record<string, ClaimValue>;
  source: ProofSource;
  profile: DemoProfile;
  /** Raw public snapshot; only its digest ends up in the credential. */
  snapshot: unknown;
  fetchedAt: number;
}

export interface TemplateDef {
  slug: TemplateSlug;
  index: string;
  kicker: string;
  name: string;
  credentialTitle: string;
  tagline: string;
  description: string;
  sourceLabel: string;
  handleLabel: string;
  handlePlaceholder: string;
  handlePrefix: string;
  handleHelp: string;
  sampleHandles: string[];
  normalizeHandle: (raw: string) => string;
  validateHandle: (handle: string) => string | null;
  sourceUrl: (handle: string) => string;
  sourcePattern: RegExp;
  claims: ClaimSpec[];
  optionalKeys: string[];
}

export interface PrimusTemplateConfig {
  x: string | null;
  github: string | null;
  hackernews: string | null;
}

export interface PrimusStatus {
  configured: boolean;
  appId: string | null;
  templates: PrimusTemplateConfig;
  env: PrimusEnv;
  extensionId: string;
  sdkVersion: string;
  serverTime: number;
}

export interface VerificationCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface VerificationReport {
  valid: boolean;
  mode: ProofMode | "unknown";
  template?: TemplateSlug;
  checks: VerificationCheck[];
  claims?: Record<string, ClaimValue>;
  level?: LevelInfo;
  trustLabel: string;
  trustNote: string;
  verifiedAt: number;
}

export type TamperKind = "claim" | "recipient" | "expiry";

export interface StoredCredential {
  envelope: ProofEnvelope;
  addedAt: number;
  origin: "issued" | "sample" | "imported";
}

export interface ActivityEvent {
  id: string;
  type: "issued" | "verified" | "shared" | "removed" | "identity" | "imported";
  title: string;
  detail: string;
  timestamp: number;
  credentialId?: string;
}

export interface PassportIdentity {
  address: string;
  createdAt: number;
}

export interface PassportState {
  version: 1;
  identity: PassportIdentity;
  credentials: StoredCredential[];
  activity: ActivityEvent[];
  samplesLoaded?: boolean;
  stats: {
    verifications: number;
  };
}
