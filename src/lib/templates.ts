import type {
  ClaimSpec,
  ClaimValue,
  LevelInfo,
  TemplateDef,
  TemplateSlug,
} from "./types";

/** Primus' public Marketplace template for X Account Ownership. */
export const PUBLIC_X_TEMPLATE_ID = "2e3160ae-8b1e-45e3-8c59-426366278b9d";

export const TEMPLATE_SLUGS: TemplateSlug[] = ["x", "github", "hackernews"];

export const MAX_LIFETIME_DAYS = 365;
export const DEFAULT_VALIDITY_DAYS = 30;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function demoTemplateId(slug: TemplateSlug): string {
  return `demo:${slug}:v1`;
}

export function isTemplateSlug(value: unknown): value is TemplateSlug {
  return typeof value === "string" && (TEMPLATE_SLUGS as string[]).includes(value);
}

const X_HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const GITHUB_LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const HN_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

export function isValidXHandle(handle: string): boolean {
  return X_HANDLE_RE.test(handle);
}

export function isValidGitHubLogin(login: string): boolean {
  return GITHUB_LOGIN_RE.test(login) && !login.includes("--");
}

export function isValidHackerNewsId(id: string): boolean {
  return HN_ID_RE.test(id);
}

const claimSpecs: Record<TemplateSlug, ClaimSpec[]> = {
  x: [
    {
      key: "screen_name",
      label: "Handle",
      primary: true,
      kind: "text",
      prefix: "@",
      hint: "Your public X handle — the only claim this credential reveals.",
    },
  ],
  github: [
    {
      key: "login",
      label: "Username",
      primary: true,
      kind: "text",
      prefix: "@",
      hint: "Always shown so the credential is tied to a real account.",
    },
    {
      key: "followers",
      label: "Followers",
      kind: "count",
      hint: "Exact follower count. Keep it private and show only your builder tier.",
    },
    {
      key: "public_repos",
      label: "Public repos",
      kind: "count",
      hint: "Number of public repositories on the profile.",
    },
    {
      key: "account_age_years",
      label: "Account age",
      kind: "years",
      hint: "Years since the GitHub account was created.",
    },
  ],
  hackernews: [
    {
      key: "id",
      label: "Username",
      primary: true,
      kind: "text",
      hint: "Your public Hacker News username.",
    },
    {
      key: "karma",
      label: "Karma",
      kind: "count",
      hint: "Exact karma total. Keep it private and show only your community tier.",
    },
    {
      key: "account_age_years",
      label: "Account age",
      kind: "years",
      hint: "Years since the account was created.",
    },
  ],
};

export const TEMPLATES: Record<TemplateSlug, TemplateDef> = {
  x: {
    slug: "x",
    index: "01",
    kicker: "Identity",
    name: "X Account Ownership",
    credentialTitle: "X Identity",
    tagline: "Prove you control an X handle without sharing a password.",
    description:
      "Live mode runs Primus' public X Account Ownership template against X and reveals only your screen name. Demo mode simulates the same claim from a handle you type.",
    sourceLabel: "api.x.com/1.1/account/settings.json",
    handleLabel: "X handle",
    handlePlaceholder: "primus_labs",
    handlePrefix: "@",
    handleHelp:
      "Demo mode simulates this proof from the handle you type. Live mode performs the real zkTLS session against X.",
    sampleHandles: ["primus_labs", "signet_demo"],
    normalizeHandle: (raw) => raw.trim().replace(/^@+/, ""),
    validateHandle: (handle) => {
      if (!handle) return "Enter the X handle you want to prove.";
      if (!isValidXHandle(handle))
        return "X handles are 1–15 characters: letters, numbers or underscores.";
      return null;
    },
    sourceUrl: () => "https://api.x.com/1.1/account/settings.json",
    sourcePattern:
      /^https:\/\/(api\.x\.com|api\.twitter\.com)\/1\.1\/account\/settings\.json(\?.*)?$/i,
    claims: claimSpecs.x,
    optionalKeys: [],
  },
  github: {
    slug: "github",
    index: "02",
    kicker: "Builder",
    name: "GitHub Builder",
    credentialTitle: "GitHub Builder",
    tagline: "Turn your public GitHub track record into a portable builder credential.",
    description:
      "Demo mode reads real public GitHub data, computes your builder tier, and lets you hide exact numbers while keeping the rank.",
    sourceLabel: "api.github.com/users/:username",
    handleLabel: "GitHub username",
    handlePlaceholder: "torvalds",
    handlePrefix: "github.com/",
    handleHelp:
      "We read only public profile data from the GitHub REST API. No login or token is required.",
    sampleHandles: ["torvalds", "sindresorhus", "gaearon"],
    normalizeHandle: (raw) => raw.trim().replace(/^@+/, ""),
    validateHandle: (handle) => {
      if (!handle) return "Enter a GitHub username.";
      if (!isValidGitHubLogin(handle))
        return "That doesn't look like a GitHub username (letters, numbers and single dashes).";
      return null;
    },
    sourceUrl: (handle) => `https://api.github.com/users/${encodeURIComponent(handle)}`,
    sourcePattern: /^https:\/\/api\.github\.com\/users\/[A-Za-z0-9-]+\/?$/,
    claims: claimSpecs.github,
    optionalKeys: ["followers", "public_repos", "account_age_years"],
  },
  hackernews: {
    slug: "hackernews",
    index: "03",
    kicker: "Community",
    name: "Hacker News Voice",
    credentialTitle: "Hacker News Voice",
    tagline: "Notarize your Hacker News standing without doxxing your numbers.",
    description:
      "Demo mode reads the public Hacker News profile API and seals a tier. Karma is optional — your standing travels without the exact total.",
    sourceLabel: "hacker-news.firebaseio.com/v0/user/:id.json",
    handleLabel: "Hacker News username",
    handlePlaceholder: "pg",
    handlePrefix: "news.ycombinator.com/user?id=",
    handleHelp: "We read only your public Hacker News profile. No login is required.",
    sampleHandles: ["pg", "patio11", "tptacek"],
    normalizeHandle: (raw) => raw.trim(),
    validateHandle: (handle) => {
      if (!handle) return "Enter a Hacker News username.";
      if (!isValidHackerNewsId(handle))
        return "Hacker News usernames are 1–32 letters, numbers, dashes or underscores.";
      return null;
    },
    sourceUrl: (handle) =>
      `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(handle)}.json`,
    sourcePattern:
      /^https:\/\/hacker-news\.firebaseio\.com\/v0\/user\/[A-Za-z0-9_-]+\.json$/,
    claims: claimSpecs.hackernews,
    optionalKeys: ["karma", "account_age_years"],
  },
};

const LEVEL_LABELS: Record<TemplateSlug, string[]> = {
  x: ["Verified Handle"],
  github: ["Contributor", "Builder", "Maintainer", "Fellow"],
  hackernews: ["Newcomer", "Regular", "Trusted", "Veteran"],
};

export function isValidLevel(slug: TemplateSlug, level: unknown): boolean {
  if (!level || typeof level !== "object") return false;
  const candidate = level as LevelInfo;
  if (!Number.isInteger(candidate.tier)) return false;
  const labels = LEVEL_LABELS[slug];
  return (
    candidate.tier >= 1 &&
    candidate.tier <= labels.length &&
    candidate.label === labels[candidate.tier - 1]
  );
}

export function computeLevel(
  slug: TemplateSlug,
  claims: Record<string, ClaimValue>,
): LevelInfo {
  const num = (key: string): number => {
    const value = claims[key];
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  if (slug === "github") {
    const followers = num("followers");
    const repos = num("public_repos");
    const age = num("account_age_years");
    let tier = 1;
    if (followers >= 500 || repos >= 100 || age >= 12) tier = 4;
    else if (followers >= 100 || repos >= 30 || age >= 8) tier = 3;
    else if (followers >= 20 || repos >= 8 || age >= 4) tier = 2;
    return { tier, label: LEVEL_LABELS.github[tier - 1] };
  }

  if (slug === "hackernews") {
    const karma = num("karma");
    const age = num("account_age_years");
    let tier = 1;
    if (karma >= 10_000 || age >= 10) tier = 4;
    else if (karma >= 1_000 || age >= 5) tier = 3;
    else if (karma >= 100 || age >= 1.5) tier = 2;
    return { tier, label: LEVEL_LABELS.hackernews[tier - 1] };
  }

  return { tier: 1, label: LEVEL_LABELS.x[0] };
}

export function levelCount(slug: TemplateSlug): number {
  return LEVEL_LABELS[slug].length;
}

export function getClaimSpec(slug: TemplateSlug, key: string): ClaimSpec | undefined {
  return TEMPLATES[slug].claims.find((claim) => claim.key === key);
}

export function getPrimaryClaimKey(slug: TemplateSlug): string {
  const primary = TEMPLATES[slug].claims.find((claim) => claim.primary);
  return primary?.key ?? TEMPLATES[slug].claims[0].key;
}

/** Human-readable claim value for cards and reports. */
export function formatClaimValue(spec: ClaimSpec, value: ClaimValue): string {
  if (spec.kind === "count") {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return formatInteger(n);
  }
  if (spec.kind === "years") {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return `${n.toFixed(1)} yrs`;
  }
  if (spec.kind === "text") {
    const text = String(value);
    return spec.prefix ? `${spec.prefix}${text}` : text;
  }
  return String(value);
}

export function formatInteger(n: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
}

export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${trimZero((n / 1_000_000).toFixed(1))}M`;
  if (n >= 10_000) return `${trimZero((n / 1_000).toFixed(1))}K`;
  if (n >= 1_000) return `${trimZero((n / 1_000).toFixed(1))}K`;
  return formatInteger(n);
}

function trimZero(value: string): string {
  return value.endsWith(".0") ? value.slice(0, -2) : value;
}

/** Years since an instant (ISO string or epoch millis), rounded to 0.1. */
export function yearsSince(input: string | number, now = Date.now()): number {
  const start = typeof input === "number" ? input : Date.parse(input);
  if (!Number.isFinite(start)) return 0;
  const years = (now - start) / (365.25 * 24 * 60 * 60 * 1000);
  return Math.max(0, Math.round(years * 10) / 10);
}

/** List the claim specs that a stored credential deliberately hides. */
export function hiddenClaimSpecs(
  slug: TemplateSlug,
  claims: Record<string, ClaimValue>,
): ClaimSpec[] {
  return TEMPLATES[slug].claims.filter(
    (spec) => !spec.primary && claims[spec.key] === undefined,
  );
}

/** List revealed claim specs in the canonical template order. */
export function revealedClaimSpecs(
  slug: TemplateSlug,
  claims: Record<string, ClaimValue>,
): ClaimSpec[] {
  return TEMPLATES[slug].claims.filter((spec) => claims[spec.key] !== undefined);
}
