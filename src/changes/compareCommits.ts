import { z } from "zod";

import type { DeployCommit } from "@qawolf/ci-sdk";

import { withCommitPaths } from "./commitPaths.js";
import {
  type GitHubApi,
  type GitHubCommit,
  gitHubCommitSchema,
  readRepositoryApi,
} from "./gitHubApi.js";

const pageSize = 100;
// The newest commits that can be sent, rounded up to whole pages.
const maxPages = 3;

const comparisonSchema = z.object({
  commits: z.array(gitHubCommitSchema),
  total_commits: z.number().int().nonnegative(),
});

export type ComparedCommits =
  | { commits: DeployCommit[]; outcome: "compared"; totalCount: number }
  | { outcome: "failed"; reason: string };

type Page =
  | { commits: GitHubCommit[]; totalCount: number; type: "read" }
  | { reason: string; type: "failed" };

async function readPage(
  api: GitHubApi,
  basehead: string,
  page: number,
): Promise<Page> {
  const answer = await readRepositoryApi(api, ["compare", basehead], {
    page: String(page),
    per_page: String(pageSize),
  });
  if (answer.type === "failed") return answer;
  const parsed = comparisonSchema.safeParse(answer.body);
  if (!parsed.success) {
    return {
      reason: "GitHub answered with a comparison this action can't read",
      type: "failed",
    };
  }
  const { commits, total_commits } = parsed.data;
  return { commits, totalCount: total_commits, type: "read" };
}

/** The commits from `head` back along first parents, newest first, as `git log --first-parent` lists them. */
function firstParentLine(
  commits: GitHubCommit[],
  head: string,
): GitHubCommit[] {
  const bySha = new Map(
    commits.map((commit) => [commit.sha.toLowerCase(), commit]),
  );
  const walk = (
    sha: string | undefined,
    line: GitHubCommit[],
  ): GitHubCommit[] => {
    const commit = sha && bySha.get(sha.toLowerCase());
    if (!commit || line.includes(commit)) return line;
    return walk(commit.parents?.[0]?.sha, [...line, commit]);
  };
  // `head` may be the abbreviated sha a workflow passed in.
  const start = commits.find(({ sha }) =>
    sha.toLowerCase().startsWith(head.toLowerCase()),
  );
  return walk(start?.sha, []);
}

/**
 * The deployment's commits after `base` up to `head`, read through the job's
 * own GitHub API without a clone. After a force push or on a new branch,
 * `base` may not be an ancestor of `head`; GitHub then compares from where
 * the two meet.
 */
export async function compareCommits(
  api: GitHubApi,
  { base, head }: { base: string; head: string },
): Promise<ComparedCommits> {
  const basehead = `${base}...${head}`;
  const first = await readPage(api, basehead, 1);
  if (first.type === "failed")
    return { outcome: "failed", reason: first.reason };
  const lastPage = Math.max(1, Math.ceil(first.totalCount / pageSize));
  const newestPages = Array.from(
    { length: Math.min(maxPages, lastPage) },
    (_, index) => lastPage - index,
  ).filter((page) => page > 1);
  const pages = await Promise.all(
    newestPages.map((page) => readPage(api, basehead, page)),
  );
  const failed = pages.find((page) => page.type === "failed");
  if (failed?.type === "failed")
    return { outcome: "failed", reason: failed.reason };
  const read = [
    ...(lastPage <= maxPages ? first.commits : []),
    ...pages.flatMap((page) => (page.type === "read" ? page.commits : [])),
  ];
  const line = firstParentLine(read, head);
  if (read.length > 0 && line.length === 0) {
    return {
      outcome: "failed",
      reason: "the deployed commit isn't among the commits GitHub compared",
    };
  }
  const unread = Math.max(0, first.totalCount - read.length);
  return {
    commits: await withCommitPaths(
      api,
      line.map(({ commit, sha }) => ({ message: commit.message, sha })),
    ),
    outcome: "compared",
    totalCount: line.length + unread,
  };
}
