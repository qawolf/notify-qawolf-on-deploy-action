import { gitHubCommit, json, makeGitHub } from "./collectChanges.test-setup.js";
import { compareCommits } from "./compareCommits.js";

const apiOf = (fetch: typeof globalThis.fetch) => ({
  baseUrl: new URL("https://github.example.com/api/v3/"),
  deadline: new AbortController().signal,
  fetch,
  name: "storefront",
  owner: "acme",
  token: "ghs_token",
  userAgent: "test",
});

// A straight line of `count` commits, `c1` the oldest and `c<count>` the newest.
const lineOf = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    gitHubCommit(
      `c${index + 1}`,
      index === 0 ? "base" : `c${index}`,
      `Change ${index + 1}`,
    ),
  );

describe("compareCommits", () => {
  it("reads only the newest pages of a long range and counts the rest as left out", async () => {
    const line = lineOf(450);
    const fetch = makeGitHub((url) => {
      if (!url.pathname.includes("/compare/")) return json({}, 404);
      const page = Number(url.searchParams.get("page"));
      return json({
        commits: line.slice((page - 1) * 100, page * 100),
        total_commits: 450,
      });
    });

    const compared = await compareCommits(apiOf(fetch), {
      base: "base",
      head: "c450",
    });

    expect(compared).toMatchObject({ outcome: "compared", totalCount: 450 });
    if (compared.outcome !== "compared") throw Error("Expected a compare");
    expect(compared.commits).toHaveLength(250);
    expect(compared.commits[0]).toEqual({ message: "Change 450", sha: "c450" });
    const pages = fetch.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter(({ pathname }) => pathname.includes("/compare/"))
      .map((url) => url.searchParams.get("page"));
    expect(pages).toEqual(["1", "5", "4", "3"]);
  });

  it("stops reading changed paths at the first lookup GitHub refuses", async () => {
    const fetch = makeGitHub((url) => {
      if (url.pathname.includes("/compare/"))
        return json({ commits: lineOf(3), total_commits: 3 });
      return url.pathname.endsWith("/c3")
        ? json({
            commit: { message: "" },
            files: [{ filename: "a.ts" }],
            sha: "c3",
          })
        : json({ message: "rate limited" }, 403);
    });

    const compared = await compareCommits(apiOf(fetch), {
      base: "base",
      head: "c3",
    });

    expect(compared).toEqual({
      commits: [
        { message: "Change 3", paths: ["a.ts"], sha: "c3" },
        { message: "Change 2", sha: "c2" },
        { message: "Change 1", sha: "c1" },
      ],
      outcome: "compared",
      totalCount: 3,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("fails when GitHub doesn't know the base, as after a force push it collected away", async () => {
    const fetch = makeGitHub(() => json({ message: "Not Found" }, 404));

    await expect(
      compareCommits(apiOf(fetch), { base: "gone", head: "c1" }),
    ).resolves.toEqual({ outcome: "failed", reason: "GitHub answered 404" });
  });

  it("starts from an abbreviated deployed sha", async () => {
    const fetch = makeGitHub((url) =>
      url.pathname.includes("/compare/")
        ? json({ commits: lineOf(2), total_commits: 2 })
        : json({}, 404),
    );

    await expect(
      compareCommits(apiOf(fetch), { base: "base", head: "C2" }),
    ).resolves.toMatchObject({ outcome: "compared", totalCount: 2 });
  });

  it("fails rather than send nothing when the deployed commit isn't among the compared ones", async () => {
    const fetch = makeGitHub(() =>
      json({ commits: lineOf(2), total_commits: 2 }),
    );

    await expect(
      compareCommits(apiOf(fetch), { base: "base", head: "main" }),
    ).resolves.toEqual({
      outcome: "failed",
      reason: "the deployed commit isn't among the commits GitHub compared",
    });
  });

  it("finds no commits when the deployed commit is the one before, as on a rollback", async () => {
    const fetch = makeGitHub(() =>
      json({ commits: [], status: "behind", total_commits: 0 }),
    );

    await expect(
      compareCommits(apiOf(fetch), { base: "c2", head: "c1" }),
    ).resolves.toEqual({ commits: [], outcome: "compared", totalCount: 0 });
  });

  it("sends both paths of a renamed file", async () => {
    const fetch = makeGitHub((url) =>
      url.pathname.includes("/compare/")
        ? json({ commits: lineOf(1), total_commits: 1 })
        : json({
            commit: { message: "" },
            files: [
              { filename: "src/new.ts", previous_filename: "src/old.ts" },
            ],
            sha: "c1",
          }),
    );

    await expect(
      compareCommits(apiOf(fetch), { base: "base", head: "c1" }),
    ).resolves.toMatchObject({
      commits: [{ paths: ["src/old.ts", "src/new.ts"], sha: "c1" }],
    });
  });
});
