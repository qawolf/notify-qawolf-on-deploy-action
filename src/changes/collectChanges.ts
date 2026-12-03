import type {
  CollectDeployChangesOfCommitsParams,
  CollectDeployChangesResult,
  DeployCommit,
  DeploymentChanges,
  FindLastDeployedCommitParams,
  FindLastDeployedCommitResult,
  LogDriver,
} from "@qawolf/ci-sdk";

import { withCommitPaths } from "./commitPaths.js";
import { compareCommits } from "./compareCommits.js";
import { type GitHubApi, apiBaseOf } from "./gitHubApi.js";
import { pushEventCommits } from "./pushEventCommits.js";

export type CollectChangesDependencies = {
  collectDeployChanges: (
    params: CollectDeployChangesOfCommitsParams,
  ) => Promise<CollectDeployChangesResult>;
  fetch: typeof fetch;
  findLastDeployedCommit: (
    params: FindLastDeployedCommitParams,
  ) => Promise<FindLastDeployedCommitResult>;
  log: LogDriver;
  /** Aborted once collecting the changes has taken too long. */
  signal: AbortSignal;
};

export type DeploymentToCollect = {
  /** `GITHUB_API_URL`, the job's own GitHub server API. */
  apiUrl: string | undefined;
  commitSha: string | undefined;
  environmentName: string;
  event: { eventName: string; payload: unknown };
  repository: { name: string; owner: string };
  service: string | undefined;
  /** The workflow's `GITHUB_TOKEN`, only ever sent to `apiUrl`. */
  token: string | undefined;
  userAgent: string;
  workspaceId: string;
};

type DeploymentCommits = { commits: DeployCommit[]; totalCount: number };

async function lastDeployedCommit(
  deps: CollectChangesDependencies,
  deployment: DeploymentToCollect,
  commitSha: string,
): Promise<string | undefined> {
  const { name, owner } = deployment.repository;
  // Only this repository's deployments count, so another repository deployed
  // into the same environment can't start the range.
  const found = await deps.findLastDeployedCommit({
    deployingCommitSha: commitSha,
    environment: { name: deployment.environmentName },
    repository: `${owner}/${name}`,
    service: deployment.service,
    workspaceId: deployment.workspaceId,
  });
  if (found.outcome === "found") return found.commitSha;
  deps.log.info(
    `ℹ️ QA Wolf named no earlier deployed commit to compare with (${found.outcome}).`,
  );
  return undefined;
}

function gitHubApiOf(
  deps: CollectChangesDependencies,
  deployment: DeploymentToCollect,
): GitHubApi | undefined {
  const baseUrl = apiBaseOf(deployment.apiUrl);
  const { token } = deployment;
  if (!token || !baseUrl) return undefined;
  return {
    ...deployment.repository,
    baseUrl,
    deadline: deps.signal,
    fetch: deps.fetch,
    token,
    userAgent: deployment.userAgent,
  };
}

async function comparedCommits(
  deps: CollectChangesDependencies,
  deployment: DeploymentToCollect,
  api: GitHubApi | undefined,
): Promise<DeploymentCommits | undefined> {
  const { commitSha } = deployment;
  if (!commitSha || !api) {
    deps.log.info(
      "ℹ️ Commits aren't compared through GitHub: it takes the deployed commit, GITHUB_TOKEN and an https GITHUB_API_URL.",
    );
    return undefined;
  }
  const base = await lastDeployedCommit(deps, deployment, commitSha);
  if (!base) return undefined;
  const compared = await compareCommits(api, { base, head: commitSha });
  if (compared.outcome === "failed") {
    deps.log.warn(
      `⚠️ Couldn't compare ${base} with ${commitSha}: ${compared.reason}.`,
    );
    return undefined;
  }
  deps.log.info(
    `ℹ️ Collecting the commits after ${base}, the commit QA Wolf last saw deployed to this environment.`,
  );
  return { commits: compared.commits, totalCount: compared.totalCount };
}

/** The commits the push of the deployed commit lists, with paths read where the event has none. */
async function pushedCommits(
  deps: CollectChangesDependencies,
  deployment: DeploymentToCollect,
  api: GitHubApi | undefined,
): Promise<DeploymentCommits | undefined> {
  const commits = pushEventCommits(deployment.event, deployment.commitSha);
  if (!commits) return undefined;
  deps.log.info("ℹ️ Collecting the commits the push event lists instead.");
  const withPaths = api ? await withCommitPaths(api, commits) : commits;
  return { commits: withPaths, totalCount: commits.length };
}

/**
 * The changes this deployment ships: the commits after the one QA Wolf last
 * saw deployed to the environment, compared through the job's own GitHub API,
 * else the commits the push of the deployed commit lists. Undefined when neither is available.
 * It reads no clone and runs no code from the repository.
 */
export async function collectChanges(
  deps: CollectChangesDependencies,
  deployment: DeploymentToCollect,
): Promise<DeploymentChanges | undefined> {
  const api = gitHubApiOf(deps, deployment);
  const read =
    (await comparedCommits(deps, deployment, api)) ??
    (await pushedCommits(deps, deployment, api));
  if (!read) {
    deps.log.warn(
      "⚠️ Found no commits to collect, so the deployment is reported without its changes.",
    );
    return undefined;
  }
  const result = await deps.collectDeployChanges({
    ...read,
    pullRequests: { token: deployment.token },
    workspaceId: deployment.workspaceId,
  });
  if (result.outcome === "collected") return result.changes;
  deps.log.warn(
    `⚠️ The deployment is reported without its changes: ${result.message}`,
  );
  return undefined;
}
