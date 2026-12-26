import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DemoFetchError,
  clearDemoCache,
  fetchDemoProfile,
} from "../server/demo";
import { TEMPLATES } from "../src/lib/templates";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

type FetchImpl = typeof fetch;

function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return Promise.resolve(handler(url, init));
  });
  return { fn, impl: fn as unknown as FetchImpl };
}

beforeEach(() => {
  clearDemoCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("fetchDemoProfile — GitHub", () => {
  it("reads a real public GitHub profile shape and computes claims", async () => {
    const { fn, impl } = mockFetch(() =>
      jsonResponse({
        login: "octocat",
        name: "The Octocat",
        avatar_url: "https://avatars.githubusercontent.com/u/583231?v=4",
        html_url: "https://github.com/octocat",
        bio: "A friendly cat",
        company: "@github",
        location: "San Francisco",
        followers: 12_345,
        public_repos: 8,
        created_at: "2011-01-25T18:44:36Z",
      }),
    );

    const result = await fetchDemoProfile("github", "  @octocat ", {
      fetchImpl: impl,
      now: () => NOW,
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(
      "https://api.github.com/users/octocat",
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: "application/vnd.github+json",
          "User-Agent": "Signet-Demo/1.0",
        }),
      }),
    );

    expect(result.claims).toEqual(result.fullClaims);
    expect(result.claims).toEqual({
      login: "octocat",
      followers: 12_345,
      public_repos: 8,
      account_age_years: 15.9,
    });
    expect(result.optionalKeys).toEqual(["followers", "public_repos", "account_age_years"]);
    expect(result.source).toEqual({
      url: "https://api.github.com/users/octocat",
      method: "GET",
      label: TEMPLATES.github.sourceLabel,
    });
    expect(result.fetchedAt).toBe(NOW);
    expect(result.profile).toMatchObject({
      displayName: "The Octocat",
      avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
      profileUrl: "https://github.com/octocat",
      bio: "A friendly cat",
    });
    expect(result.profile.meta).toEqual(
      expect.arrayContaining([
        { label: "Company", value: "@github" },
        { label: "Location", value: "San Francisco" },
      ]),
    );
    expect(result.snapshot).toEqual({
      login: "octocat",
      name: "The Octocat",
      followers: 12_345,
      public_repos: 8,
      created_at: "2011-01-25T18:44:36Z",
      html_url: "https://github.com/octocat",
    });
  });

  it("falls back gracefully on missing optional profile fields", async () => {
    const { impl } = mockFetch(() =>
      jsonResponse({
        login: "octocat",
        followers: "42",
        public_repos: null,
        created_at: "not-a-date",
        bio: "   ",
        avatar_url: "javascript:alert(1)",
        html_url: "https://evil.example/octocat",
      }),
    );

    const result = await fetchDemoProfile("github", "octocat", {
      fetchImpl: impl,
      now: () => NOW,
    });

    expect(result.claims).toEqual({
      login: "octocat",
      followers: 42,
      public_repos: 0,
      account_age_years: 0,
    });
    expect(result.profile).toMatchObject({
      displayName: "octocat",
      avatarUrl: null,
      bio: null,
      profileUrl: "https://github.com/octocat",
    });
    expect(result.profile.meta).toEqual([]);
  });

  it("clamps unreasonable numbers and strips unsafe profile text", async () => {
    const { impl } = mockFetch(() =>
      jsonResponse({
        login: "octocat",
        followers: 9e99,
        public_repos: -3,
        created_at: "2011-01-25T18:44:36Z",
        name: "  ".padEnd(120, " "),
        bio: "x".repeat(500),
        company: "C".repeat(120),
        location: "L".repeat(120),
      }),
    );

    const result = await fetchDemoProfile("github", "octocat", {
      fetchImpl: impl,
      now: () => NOW,
    });

    expect(result.claims.followers).toBe(1_000_000_000);
    expect(result.claims.public_repos).toBe(0);
    expect(result.profile.displayName).toBe("octocat");
    expect(result.profile.bio).toHaveLength(240);
    expect(result.profile.meta).toEqual([
      { label: "Joined", value: expect.any(String) },
      { label: "Company", value: "C".repeat(60) },
      { label: "Location", value: "L".repeat(60) },
    ]);
  });

  it("reports a missing GitHub user as a 404", async () => {
    const { impl } = mockFetch(() => jsonResponse({ message: "Not Found" }, 404));
    await expect(
      fetchDemoProfile("github", "definitely-not-a-real-user-xyz", {
        fetchImpl: impl,
        now: () => NOW,
      }),
    ).rejects.toMatchObject({
      name: "DemoFetchError",
      status: 404,
      message: expect.stringMatching(/No GitHub user named/),
    });
  });

  it("surfaces GitHub rate limits as 429 with the reset time and a token hint", async () => {
    const resetEpoch = Math.floor(Date.UTC(2026, 11, 23, 13, 30, 0) / 1000);
    const zeroRemaining = mockFetch(() =>
      jsonResponse({ message: "rate limit" }, 403, {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(resetEpoch),
      }),
    );
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: zeroRemaining.impl, now: () => NOW }),
    ).rejects.toMatchObject({
      status: 429,
      message: expect.stringMatching(/It resets around .+ Set GITHUB_TOKEN in \.env/),
    });

    clearDemoCache();
    const tooMany = mockFetch(() => jsonResponse({ message: "slow down" }, 429));
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: tooMany.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 429 });
  });

  it("sends GITHUB_TOKEN when configured and omits Authorization otherwise", async () => {
    const seenHeaders: Array<Record<string, string>> = [];
    const { impl } = mockFetch((_url, init) => {
      seenHeaders.push({ ...(init?.headers as Record<string, string>) });
      return jsonResponse({ login: "octocat", followers: 1, public_repos: 1, created_at: "" });
    });

    vi.stubEnv("GITHUB_TOKEN", "  ghp_example_token  ");
    await fetchDemoProfile("github", "octocat", { fetchImpl: impl, now: () => NOW });
    expect(seenHeaders[0].Authorization).toBe("Bearer ghp_example_token");

    clearDemoCache();
    vi.stubEnv("GITHUB_TOKEN", "");
    await fetchDemoProfile("github", "octocat", { fetchImpl: impl, now: () => NOW });
    expect(seenHeaders[1]).not.toHaveProperty("Authorization");
  });

  it("maps other HTTP errors and network failures to 502/504", async () => {
    const forbidden = mockFetch(() =>
      jsonResponse({ message: "forbidden" }, 403, { "x-ratelimit-remaining": "4999" }),
    );
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: forbidden.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/HTTP 403/) });

    clearDemoCache();
    const serverError = mockFetch(() => jsonResponse({ message: "boom" }, 500));
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: serverError.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/HTTP 500/) });

    clearDemoCache();
    const badJson = mockFetch(
      () => new Response("<html>oops</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    );
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: badJson.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/wasn't valid JSON/) });

    clearDemoCache();
    const missingLogin = mockFetch(() => jsonResponse({ followers: 1 }));
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: missingLogin.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/didn't include a login/) });

    clearDemoCache();
    const offline = mockFetch(() => Promise.reject(new TypeError("fetch failed")));
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: offline.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/Could not reach GitHub/) });

    clearDemoCache();
    const timeout = mockFetch(() => {
      const error = new Error("The operation timed out");
      error.name = "TimeoutError";
      return Promise.reject(error);
    });
    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: timeout.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 504, message: expect.stringMatching(/took too long/) });
  });
});

describe("fetchDemoProfile — Hacker News", () => {
  it("reads a public Hacker News profile and strips HTML from the bio", async () => {
    const { fn, impl } = mockFetch(() =>
      jsonResponse({
        id: "pg",
        karma: 157_316,
        created: 1160418092,
        about: "<p>Bug fixer &amp; essayist.</p>",
        submitted: 123_456,
      }),
    );

    const result = await fetchDemoProfile("hackernews", "pg", {
      fetchImpl: impl,
      now: () => NOW,
    });

    expect(fn).toHaveBeenCalledWith(
      "https://hacker-news.firebaseio.com/v0/user/pg.json",
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: "application/json" }),
      }),
    );
    expect(result.claims).toEqual({
      id: "pg",
      karma: 157_316,
      account_age_years: 20.2,
    });
    expect(result.fullClaims).toEqual(result.claims);
    expect(result.optionalKeys).toEqual(["karma", "account_age_years"]);
    expect(result.profile).toMatchObject({
      displayName: "pg",
      avatarUrl: null,
      bio: "Bug fixer & essayist.",
      profileUrl: "https://news.ycombinator.com/user?id=pg",
    });
    expect(result.profile.meta).toEqual([
      { label: "Joined", value: expect.any(String) },
      { label: "Submissions", value: "123,456" },
    ]);
    expect(result.source.url).toBe("https://hacker-news.firebaseio.com/v0/user/pg.json");
    expect(result.snapshot).toEqual({
      id: "pg",
      created: 1160418092,
      karma: 157_316,
      submitted: 123_456,
    });
  });

  it("handles a missing user (null payload) as a 404", async () => {
    const { impl } = mockFetch(() => new Response("null", { status: 200 }));
    await expect(
      fetchDemoProfile("hackernews", "ghost_user_xyz", { fetchImpl: impl, now: () => NOW }),
    ).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/No Hacker News user named/),
    });
  });

  it("handles HTTP errors and unexpected payloads", async () => {
    const down = mockFetch(() => jsonResponse({}, 503));
    await expect(
      fetchDemoProfile("hackernews", "pg", { fetchImpl: down.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502 });

    clearDemoCache();
    const arrayPayload = mockFetch(() => jsonResponse([1, 2, 3]));
    await expect(
      fetchDemoProfile("hackernews", "pg", { fetchImpl: arrayPayload.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/unexpected profile payload/) });

    clearDemoCache();
    const timeout = mockFetch(() => {
      const error = new Error("aborted");
      error.name = "AbortError";
      return Promise.reject(error);
    });
    await expect(
      fetchDemoProfile("hackernews", "pg", { fetchImpl: timeout.impl, now: () => NOW }),
    ).rejects.toMatchObject({ status: 504, message: expect.stringMatching(/took too long/) });
  });

  it("handles profiles missing optional fields", async () => {
    const { impl } = mockFetch(() => jsonResponse({}));
    const result = await fetchDemoProfile("hackernews", "lurker", {
      fetchImpl: impl,
      now: () => NOW,
    });
    expect(result.claims).toEqual({ id: "lurker", karma: 0, account_age_years: 0 });
    expect(result.profile.bio).toBeNull();
    expect(result.profile.meta).toEqual([]);
    expect(result.snapshot).toEqual({
      id: "lurker",
      created: null,
      karma: 0,
      submitted: null,
    });
  });
});

describe("fetchDemoProfile — X simulation", () => {
  it("simulates an X credential without calling the network", async () => {
    const { fn, impl } = mockFetch(() => {
      throw new Error("Network should not be called for simulated X");
    });

    const result = await fetchDemoProfile("x", "  @primus_labs ", {
      fetchImpl: impl,
      now: () => NOW,
    });

    expect(fn).not.toHaveBeenCalled();
    expect(result.claims).toEqual({ screen_name: "primus_labs" });
    expect(result.fullClaims).toEqual({ screen_name: "primus_labs" });
    expect(result.optionalKeys).toEqual([]);
    expect(result.source).toEqual({
      url: TEMPLATES.x.sourceUrl("primus_labs"),
      method: "GET",
      label: TEMPLATES.x.sourceLabel,
    });
    expect(result.profile).toMatchObject({
      displayName: "@primus_labs",
      avatarUrl: null,
      bio: expect.stringMatching(/Simulated X identity/),
      note: expect.stringMatching(/simulates this claim/),
    });
    expect(result.snapshot).toEqual({ simulated: true, screen_name: "primus_labs" });
    expect(result.fetchedAt).toBe(NOW);
  });
});

describe("fetchDemoProfile — validation & caching", () => {
  it("rejects unknown templates and invalid handles without fetching", async () => {
    const { fn, impl } = mockFetch(() => jsonResponse({}));

    await expect(
      fetchDemoProfile("linkedin" as never, "someone", { fetchImpl: impl }),
    ).rejects.toMatchObject({ status: 404 });

    const invalidHandle = [
      ["github", "  "],
      ["github", "bad--name"],
      ["x", "bad name"],
      ["hackernews", "bad name"],
    ] as const;

    for (const [slug, handle] of invalidHandle) {
      await expect(
        fetchDemoProfile(slug, handle, { fetchImpl: impl, now: () => NOW }),
      ).rejects.toMatchObject({ status: 400 });
    }

    expect(fn).not.toHaveBeenCalled();
    expect(new DemoFetchError(400, "x")).toBeInstanceOf(Error);
  });

  it("caches results per template and case-insensitive handle", async () => {
    const { fn, impl } = mockFetch(() =>
      jsonResponse({
        login: "octocat",
        followers: 10,
        public_repos: 1,
        created_at: "2020-01-01T00:00:00Z",
      }),
    );

    const first = await fetchDemoProfile("github", "octocat", {
      fetchImpl: impl,
      now: () => NOW,
    });
    const second = await fetchDemoProfile("github", "OctoCat", {
      fetchImpl: impl,
      now: () => NOW + 60_000,
    });
    expect(second).toBe(first);
    expect(fn).toHaveBeenCalledTimes(1);

    // Different template is a different cache entry.
    const x = await fetchDemoProfile("x", "octocat", { fetchImpl: impl, now: () => NOW });
    expect(x.claims).toEqual({ screen_name: "octocat" });
    expect(fn).toHaveBeenCalledTimes(1);

    // Expired entries are refetched.
    const later = await fetchDemoProfile("github", "octocat", {
      fetchImpl: impl,
      now: () => NOW + 6 * 60 * 1000,
    });
    expect(later).not.toBe(first);
    expect(fn).toHaveBeenCalledTimes(2);

    // skipCache bypasses a warm entry.
    const fresh = await fetchDemoProfile("github", "octocat", {
      fetchImpl: impl,
      now: () => NOW + 6 * 60 * 1000,
      skipCache: true,
    });
    expect(fresh).not.toBe(later);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not cache failed fetches", async () => {
    let attempt = 0;
    const { fn, impl } = mockFetch(() => {
      attempt += 1;
      if (attempt === 1) return jsonResponse({ message: "Not Found" }, 404);
      return jsonResponse({ login: "octocat", followers: 1, public_repos: 1, created_at: "" });
    });

    await expect(
      fetchDemoProfile("github", "octocat", { fetchImpl: impl, now: () => NOW }),
    ).rejects.toBeInstanceOf(DemoFetchError);
    const ok = await fetchDemoProfile("github", "octocat", { fetchImpl: impl, now: () => NOW });
    expect(ok.claims.login).toBe("octocat");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
