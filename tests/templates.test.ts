import { describe, expect, it } from "vitest";
import {
  TEMPLATES,
  TEMPLATE_SLUGS,
  compactNumber,
  computeLevel,
  formatClaimValue,
  getClaimSpec,
  getPrimaryClaimKey,
  hiddenClaimSpecs,
  isTemplateSlug,
  isValidGitHubLogin,
  isValidHackerNewsId,
  isValidLevel,
  isValidXHandle,
  levelCount,
  revealedClaimSpecs,
  yearsSince,
} from "../src/lib/templates";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);

describe("templates registry", () => {
  it("registers the three credential templates in display order", () => {
    expect(TEMPLATE_SLUGS).toEqual(["x", "github", "hackernews"]);
    for (const slug of TEMPLATE_SLUGS) {
      const template = TEMPLATES[slug];
      expect(template.slug).toBe(slug);
      expect(template.claims.filter((claim) => claim.primary)).toHaveLength(1);
      expect(template.claims[0].primary).toBe(true);
      expect(template.name.length).toBeGreaterThan(0);
      expect(template.sampleHandles.length).toBeGreaterThan(0);
    }
  });

  it("only recognizes known template slugs", () => {
    expect(isTemplateSlug("github")).toBe(true);
    expect(isTemplateSlug("hackernews")).toBe(true);
    expect(isTemplateSlug("x")).toBe(true);
    expect(isTemplateSlug("linkedin")).toBe(false);
    expect(isTemplateSlug(null)).toBe(false);
    expect(isTemplateSlug("")).toBe(false);
  });

  it("points each template at its public data source", () => {
    expect(TEMPLATES.github.sourceUrl("torvalds")).toBe(
      "https://api.github.com/users/torvalds",
    );
    expect(TEMPLATES.github.sourcePattern.test("https://api.github.com/users/torvalds")).toBe(
      true,
    );
    expect(TEMPLATES.hackernews.sourceUrl("pg")).toBe(
      "https://hacker-news.firebaseio.com/v0/user/pg.json",
    );
    expect(
      TEMPLATES.hackernews.sourcePattern.test(
        "https://hacker-news.firebaseio.com/v0/user/pg.json",
      ),
    ).toBe(true);
    expect(TEMPLATES.x.sourceUrl("primus_labs")).toBe(
      "https://api.x.com/1.1/account/settings.json",
    );
    expect(TEMPLATES.x.sourceUrl("other")).toBe(TEMPLATES.x.sourceUrl("primus_labs"));
  });
});

describe("handle validation", () => {
  it("normalizes handles by trimming whitespace and leading @", () => {
    expect(TEMPLATES.github.normalizeHandle("  @torvalds  ")).toBe("torvalds");
    expect(TEMPLATES.x.normalizeHandle("  @primus_labs  ")).toBe("primus_labs");
    expect(TEMPLATES.github.normalizeHandle("torvalds")).toBe("torvalds");
    // Hacker News ids never use @, so only whitespace is trimmed.
    expect(TEMPLATES.hackernews.normalizeHandle("  pg  ")).toBe("pg");
  });

  it("validates X handles", () => {
    expect(isValidXHandle("primus_labs")).toBe(true);
    expect(isValidXHandle("a")).toBe(true);
    expect(isValidXHandle("a".repeat(15))).toBe(true);
    expect(isValidXHandle("a".repeat(16))).toBe(false);
    expect(isValidXHandle("bad-handle")).toBe(false);
    expect(isValidXHandle("has space")).toBe(false);
    expect(isValidXHandle("")).toBe(false);
  });

  it("validates GitHub logins, including the no-double-dash rule", () => {
    expect(isValidGitHubLogin("torvalds")).toBe(true);
    expect(isValidGitHubLogin("sindresorhus")).toBe(true);
    expect(isValidGitHubLogin("a")).toBe(true);
    expect(isValidGitHubLogin("user-name")).toBe(true);
    expect(isValidGitHubLogin("user--name")).toBe(false);
    expect(isValidGitHubLogin("-leading")).toBe(false);
    expect(isValidGitHubLogin("trailing-")).toBe(false);
    expect(isValidGitHubLogin("a".repeat(40))).toBe(false);
    expect(isValidGitHubLogin("under_score")).toBe(false);
    expect(isValidGitHubLogin("")).toBe(false);
  });

  it("validates Hacker News ids", () => {
    expect(isValidHackerNewsId("pg")).toBe(true);
    expect(isValidHackerNewsId("patio11")).toBe(true);
    expect(isValidHackerNewsId("user_name-1")).toBe(true);
    expect(isValidHackerNewsId("has space")).toBe(false);
    expect(isValidHackerNewsId("")).toBe(false);
    expect(isValidHackerNewsId("x".repeat(33))).toBe(false);
  });

  it("exposes user-facing validation errors", () => {
    expect(TEMPLATES.github.validateHandle("")).toMatch(/Enter a GitHub username/);
    expect(TEMPLATES.github.validateHandle("Bad--Name")).toMatch(/doesn't look like/);
    expect(TEMPLATES.github.validateHandle("torvalds")).toBeNull();
    expect(TEMPLATES.hackernews.validateHandle("bad name")).toMatch(/Hacker News usernames/);
    expect(TEMPLATES.hackernews.validateHandle("pg")).toBeNull();
    expect(TEMPLATES.x.validateHandle("bad name")).toMatch(/X handles/);
    expect(TEMPLATES.x.validateHandle("primus_labs")).toBeNull();
  });
});

describe("tier computation", () => {
  it("gives X credentials the single Verified Handle tier", () => {
    expect(levelCount("x")).toBe(1);
    expect(computeLevel("x", { screen_name: "primus_labs" })).toEqual({
      tier: 1,
      label: "Verified Handle",
    });
  });

  it("computes GitHub builder tiers from followers, repos or account age", () => {
    expect(computeLevel("github", { login: "newbie" })).toEqual({
      tier: 1,
      label: "Contributor",
    });
    expect(
      computeLevel("github", { login: "a", followers: 20, public_repos: 0, account_age_years: 0 }),
    ).toEqual({ tier: 2, label: "Builder" });
    expect(
      computeLevel("github", { login: "b", followers: 0, public_repos: 8, account_age_years: 0 }),
    ).toEqual({ tier: 2, label: "Builder" });
    expect(
      computeLevel("github", { login: "c", followers: 0, public_repos: 0, account_age_years: 4 }),
    ).toEqual({ tier: 2, label: "Builder" });

    expect(
      computeLevel("github", { login: "d", followers: 100, public_repos: 0, account_age_years: 0 }),
    ).toEqual({ tier: 3, label: "Maintainer" });
    expect(
      computeLevel("github", { login: "e", followers: 0, public_repos: 30, account_age_years: 0 }),
    ).toEqual({ tier: 3, label: "Maintainer" });
    expect(
      computeLevel("github", { login: "f", followers: 0, public_repos: 0, account_age_years: 8 }),
    ).toEqual({ tier: 3, label: "Maintainer" });

    expect(
      computeLevel("github", {
        login: "torvalds",
        followers: 254_900,
        public_repos: 12,
        account_age_years: 15.3,
      }),
    ).toEqual({ tier: 4, label: "Fellow" });
    expect(
      computeLevel("github", { login: "g", followers: 500, public_repos: 0, account_age_years: 0 }),
    ).toEqual({ tier: 4, label: "Fellow" });
    expect(
      computeLevel("github", { login: "h", followers: 0, public_repos: 100, account_age_years: 0 }),
    ).toEqual({ tier: 4, label: "Fellow" });
    expect(
      computeLevel("github", { login: "i", followers: 0, public_repos: 0, account_age_years: 12 }),
    ).toEqual({ tier: 4, label: "Fellow" });
  });

  it("computes Hacker News tiers from karma or account age", () => {
    expect(computeLevel("hackernews", { id: "new" })).toEqual({
      tier: 1,
      label: "Newcomer",
    });
    expect(computeLevel("hackernews", { id: "a", karma: 100 })).toEqual({
      tier: 2,
      label: "Regular",
    });
    expect(computeLevel("hackernews", { id: "b", account_age_years: 1.5 })).toEqual({
      tier: 2,
      label: "Regular",
    });
    expect(computeLevel("hackernews", { id: "c", karma: 1_000 })).toEqual({
      tier: 3,
      label: "Trusted",
    });
    expect(computeLevel("hackernews", { id: "d", account_age_years: 5 })).toEqual({
      tier: 3,
      label: "Trusted",
    });
    expect(computeLevel("hackernews", { id: "pg", karma: 157_316, account_age_years: 19.4 })).toEqual(
      { tier: 4, label: "Veteran" },
    );
    expect(computeLevel("hackernews", { id: "e", account_age_years: 10 })).toEqual({
      tier: 4,
      label: "Veteran",
    });
  });

  it("validates tier objects against the template ladder", () => {
    expect(isValidLevel("github", { tier: 4, label: "Fellow" })).toBe(true);
    expect(isValidLevel("github", { tier: 4, label: "Maintainer" })).toBe(false);
    expect(isValidLevel("github", { tier: 5, label: "Fellow" })).toBe(false);
    expect(isValidLevel("github", { tier: 1.5, label: "Contributor" })).toBe(false);
    expect(isValidLevel("x", { tier: 1, label: "Verified Handle" })).toBe(true);
    expect(isValidLevel("x", { tier: 2, label: "Verified Handle" })).toBe(false);
    expect(isValidLevel("hackernews", null)).toBe(false);
    expect(isValidLevel("hackernews", "Veteran")).toBe(false);
  });
});

describe("claim helpers", () => {
  it("identifies the primary claim for each template", () => {
    expect(getPrimaryClaimKey("x")).toBe("screen_name");
    expect(getPrimaryClaimKey("github")).toBe("login");
    expect(getPrimaryClaimKey("hackernews")).toBe("id");
  });

  it("splits revealed and hidden claim specs", () => {
    const full = { login: "torvalds", followers: 254_900, public_repos: 12, account_age_years: 15.3 };
    expect(revealedClaimSpecs("github", full).map((spec) => spec.key)).toEqual([
      "login",
      "followers",
      "public_repos",
      "account_age_years",
    ]);
    expect(hiddenClaimSpecs("github", full)).toEqual([]);

    const minimal = { login: "torvalds" };
    expect(revealedClaimSpecs("github", minimal).map((spec) => spec.key)).toEqual(["login"]);
    expect(hiddenClaimSpecs("github", minimal).map((spec) => spec.key)).toEqual([
      "followers",
      "public_repos",
      "account_age_years",
    ]);
  });

  it("formats claim values for display", () => {
    const github = TEMPLATES.github;
    const followersSpec = getClaimSpec("github", "followers")!;
    const reposSpec = getClaimSpec("github", "public_repos")!;
    const ageSpec = getClaimSpec("github", "account_age_years")!;
    const loginSpec = getClaimSpec("github", "login")!;
    expect(formatClaimValue(followersSpec, 254_900)).toBe("254,900");
    expect(formatClaimValue(reposSpec, 12)).toBe("12");
    expect(formatClaimValue(ageSpec, 15.3)).toBe("15.3 yrs");
    expect(formatClaimValue(loginSpec, "torvalds")).toBe("@torvalds");
    expect(github.claims.map((claim) => claim.key)).toContain("login");
  });

  it("computes years since an ISO date or epoch millis, rounded to 0.1", () => {
    expect(yearsSince(NOW - 365.25 * 24 * 60 * 60 * 1000, NOW)).toBe(1);
    expect(yearsSince(new Date(NOW - 5000).toISOString(), NOW)).toBe(0);
    expect(yearsSince("not-a-date", NOW)).toBe(0);
    expect(yearsSince(Date.UTC(2011, 8, 3), NOW)).toBe(15.3);
    expect(yearsSince(NOW + 1_000_000, NOW)).toBe(0);
  });

  it("compacts large counts", () => {
    expect(compactNumber(999)).toBe("999");
    expect(compactNumber(1_500)).toBe("1.5K");
    expect(compactNumber(12_000)).toBe("12K");
    expect(compactNumber(157_316)).toBe("157.3K");
    expect(compactNumber(2_000_000)).toBe("2M");
  });
});
