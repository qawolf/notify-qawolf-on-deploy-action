import type { DeployCommit } from "@qawolf/ci-sdk";

import {
  type GitHubApi,
  gitHubCommitSchema,
  readRepositoryApi,
} from "./gitHubApi.js";

// The newest commits whose changed paths are read, one request each.
const maxPathLookups = 50;

/** The paths a commit changed, a renamed file's old path included. */
async function pathsOf(
  api: GitHubApi,
  sha: string,
): Promise<string[] | undefined> {
  const answer = await readRepositoryApi(api, ["commits", sha]);
  if (answer.type === "failed") return undefined;
  const parsed = gitHubCommitSchema.safeParse(answer.body);
  if (!parsed.success) return undefined;
  const files = parsed.data.files ?? [];
  return [
    ...new Set(
      files.flatMap(({ filename, previous_filename }) =>
        previous_filename ? [previous_filename, filename] : [filename],
      ),
    ),
  ];
}

/**
 * The commits with the paths the newest of them changed, read for the ones
 * without paths, one request each, stopping at the first that fails so a
 * rate limit isn't hammered.
 */
export async function withCommitPaths(
  api: GitHubApi,
  commits: DeployCommit[],
): Promise<DeployCommit[]> {
  const lookedUp = commits.slice(0, maxPathLookups);
  const readPaths = async (
    index: number,
    found: (string[] | undefined)[],
  ): Promise<(string[] | undefined)[]> => {
    const commit = lookedUp[index];
    if (!commit) return found;
    if (commit.paths) return readPaths(index + 1, [...found, commit.paths]);
    const paths = await pathsOf(api, commit.sha);
    return paths ? readPaths(index + 1, [...found, paths]) : found;
  };
  const paths = await readPaths(0, []);
  return commits.map((commit, index) => {
    const changed = paths[index] ?? commit.paths;
    return changed ? { ...commit, paths: changed } : commit;
  });
}
