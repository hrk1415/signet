import type {
  ClaimValue,
  DemoFetchResult,
  DemoProfile,
  TemplateDef,
  TemplateSlug,
} from "../src/lib/types";
import { TEMPLATES, yearsSince } from "../src/lib/templates";
import { formatDateTime, formatMonthYear } from "../src/lib/format";

const FETCH_TIMEOUT_MS = 9_000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_COUNT = 1_000_000_000;

export class DemoFetchError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "DemoFetchError";
    this.status = status;
  }
}

interface CacheEntry {
  expires: number;
  result: DemoFetchResult;
}

const cache = new Map<string, CacheEntry>();

export function clearDemoCache(): void {
  cache.clear();
}

interface DemoFetchOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  skipCache?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_COUNT, Math.trunc(n));
}

function isAbortLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}

function stripHtml(input: string): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildXDemo(template: TemplateDef, handle: string, now: number): DemoFetchResult {
  const claims: Record<string, ClaimValue> = { screen_name: handle };
  return {
    claims: { ...claims },
    fullClaims: { ...claims },
    optionalKeys: [...template.optionalKeys],
    source: {
      url: template.sourceUrl(handle),
      method: "GET",
      label: template.sourceLabel,
    },
    profile: {
      displayName: `@${handle}`,
      avatarUrl: null,
      bio: "Simulated X identity for demo mode. In live mode, Primus zkTLS attests a real X session instead.",
      profileUrl: null,
      meta: [{ label: "Attestation", value: "Simulated locally" }],
      note: "X's API requires authentication, so demo mode simulates this claim. Connect Primus credentials and use Live mode for a real attestation.",
    },
    snapshot: { simulated: true, screen_name: handle },
    fetchedAt: now,
  };
}

async function fetchGitHubDemo(
  template: TemplateDef,
  handle: string,
  fetchImpl: typeof fetch,
  now: number,
): Promise<DemoFetchResult> {
  const url = template.sourceUrl(handle);
  // Optional personal token: raises GitHub's 60 req/hour unauthenticated limit
  // to 5,000 req/hour. Only the public profile endpoint is ever requested.
  const githubToken = (process.env.GITHUB_TOKEN ?? "").trim();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Signet-Demo/1.0",
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    if (isAbortLike(error)) {
      throw new DemoFetchError(504, "GitHub took too long to respond. Please try again.");
    }
    throw new DemoFetchError(502, "Could not reach GitHub's public API from the server.");
  }

  if (res.status === 404) {
    throw new DemoFetchError(404, `No GitHub user named “${handle}” was found.`);
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (res.status === 429 || remaining === "0") {
      const resetEpoch = Number(res.headers.get("x-ratelimit-reset"));
      const resetNote =
        Number.isFinite(resetEpoch) && resetEpoch > 0
          ? ` It resets around ${formatDateTime(resetEpoch * 1000)}.`
          : "";
      const tokenHint = githubToken
        ? ""
        : " Set GITHUB_TOKEN in .env to raise the limit.";
      throw new DemoFetchError(
        429,
        `GitHub's public API rate limit was reached for this server.${resetNote}${tokenHint} Or try a Hacker News credential.`,
      );
    }
    throw new DemoFetchError(502, "GitHub refused the profile request (HTTP 403).");
  }
  if (!res.ok) {
    throw new DemoFetchError(502, `GitHub returned an unexpected status (HTTP ${res.status}).`);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new DemoFetchError(502, "GitHub returned a response that wasn't valid JSON.");
  }
  if (!isRecord(data) || typeof data.login !== "string" || data.login.length === 0) {
    throw new DemoFetchError(502, "GitHub's response didn't include a login.");
  }

  const login = data.login;
  const followers = toCount(data.followers);
  const publicRepos = toCount(data.public_repos);
  const createdAt = typeof data.created_at === "string" ? data.created_at : "";
  const hasValidCreatedAt = createdAt !== "" && Number.isFinite(Date.parse(createdAt));
  const accountAgeYears = hasValidCreatedAt ? yearsSince(createdAt, now) : 0;

  const claims: Record<string, ClaimValue> = {
    login,
    followers,
    public_repos: publicRepos,
    account_age_years: accountAgeYears,
  };

  const meta: Array<{ label: string; value: string }> = [];
  if (hasValidCreatedAt) {
    meta.push({ label: "Joined", value: formatMonthYear(createdAt) });
  }
  if (typeof data.company === "string" && data.company.trim() !== "") {
    meta.push({ label: "Company", value: data.company.trim().slice(0, 60) });
  }
  if (typeof data.location === "string" && data.location.trim() !== "") {
    meta.push({ label: "Location", value: data.location.trim().slice(0, 60) });
  }

  const avatarUrl =
    typeof data.avatar_url === "string" && /^https?:\/\//i.test(data.avatar_url)
      ? data.avatar_url
      : null;
  const profileUrl =
    typeof data.html_url === "string" && /^https:\/\/github\.com\//i.test(data.html_url)
      ? data.html_url
      : `https://github.com/${encodeURIComponent(login)}`;

  const profile: DemoProfile = {
    displayName: typeof data.name === "string" && data.name.trim() !== "" ? data.name.trim() : login,
    avatarUrl,
    bio:
      typeof data.bio === "string" && data.bio.trim() !== ""
        ? data.bio.trim().slice(0, 240)
        : null,
    profileUrl,
    meta,
  };

  return {
    claims: { ...claims },
    fullClaims: { ...claims },
    optionalKeys: [...template.optionalKeys],
    source: { url, method: "GET", label: template.sourceLabel },
    profile,
    snapshot: {
      login,
      name: typeof data.name === "string" ? data.name : null,
      followers,
      public_repos: publicRepos,
      created_at: createdAt,
      html_url: profileUrl,
    },
    fetchedAt: now,
  };
}

async function fetchHackerNewsDemo(
  template: TemplateDef,
  handle: string,
  fetchImpl: typeof fetch,
  now: number,
): Promise<DemoFetchResult> {
  const url = template.sourceUrl(handle);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": "Signet-Demo/1.0" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    if (isAbortLike(error)) {
      throw new DemoFetchError(504, "Hacker News took too long to respond. Please try again.");
    }
    throw new DemoFetchError(502, "Could not reach the Hacker News API from the server.");
  }

  if (res.status === 404) {
    throw new DemoFetchError(404, `No Hacker News user named “${handle}” was found.`);
  }
  if (!res.ok) {
    throw new DemoFetchError(
      502,
      `Hacker News returned an unexpected status (HTTP ${res.status}).`,
    );
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new DemoFetchError(502, "Hacker News returned a response that wasn't valid JSON.");
  }
  if (data === null) {
    throw new DemoFetchError(404, `No Hacker News user named “${handle}” was found.`);
  }
  if (!isRecord(data)) {
    throw new DemoFetchError(502, "Hacker News returned an unexpected profile payload.");
  }

  const id = typeof data.id === "string" && data.id.length > 0 ? data.id : handle;
  const karma = toCount(data.karma);
  const createdSec = Number(data.created);
  const hasValidCreated = Number.isFinite(createdSec) && createdSec > 0;
  const accountAgeYears = hasValidCreated ? yearsSince(createdSec * 1000, now) : 0;

  const claims: Record<string, ClaimValue> = {
    id,
    karma,
    account_age_years: accountAgeYears,
  };

  const meta: Array<{ label: string; value: string }> = [];
  if (hasValidCreated) {
    meta.push({ label: "Joined", value: formatMonthYear(createdSec * 1000) });
  }
  const submittedRaw = Number(data.submitted);
  const submitted =
    data.submitted !== undefined &&
    data.submitted !== null &&
    Number.isFinite(submittedRaw) &&
    submittedRaw >= 0
      ? submittedRaw
      : null;
  if (submitted !== null) {
    meta.push({ label: "Submissions", value: new Intl.NumberFormat("en-US").format(submitted) });
  }

  const about = typeof data.about === "string" ? stripHtml(data.about) : "";

  const profile: DemoProfile = {
    displayName: id,
    avatarUrl: null,
    bio: about ? about.slice(0, 260) : null,
    profileUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(id)}`,
    meta,
  };

  return {
    claims: { ...claims },
    fullClaims: { ...claims },
    optionalKeys: [...template.optionalKeys],
    source: { url, method: "GET", label: template.sourceLabel },
    profile,
    snapshot: { id, created: hasValidCreated ? createdSec : null, karma, submitted },
    fetchedAt: now,
  };
}

/**
 * Reads a real public profile for GitHub and Hacker News, and builds a clearly
 * labelled simulated identity for X (whose API needs authentication).
 */
export async function fetchDemoProfile(
  slug: TemplateSlug,
  rawHandle: string,
  options: DemoFetchOptions = {},
): Promise<DemoFetchResult> {
  const template = TEMPLATES[slug];
  if (!template) throw new DemoFetchError(404, "Unknown credential template.");

  const handle = template.normalizeHandle(rawHandle ?? "");
  const invalid = template.validateHandle(handle);
  if (invalid) throw new DemoFetchError(400, invalid);

  const now = options.now?.() ?? Date.now();
  const key = `${slug}:${handle.toLowerCase()}`;
  if (!options.skipCache) {
    const cached = cache.get(key);
    if (cached && cached.expires > now) return cached.result;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let result: DemoFetchResult;
  if (slug === "x") {
    result = buildXDemo(template, handle, now);
  } else if (slug === "github") {
    result = await fetchGitHubDemo(template, handle, fetchImpl, now);
  } else {
    result = await fetchHackerNewsDemo(template, handle, fetchImpl, now);
  }

  cache.set(key, { expires: now + CACHE_TTL_MS, result });
  return result;
}
