import type {
  CollectDeployChangesOfPullRequestParams,
  CollectDeployChangesResult,
  DeploymentChanges,
  LogDriver,
} from "@qawolf/ci-sdk";

export type CollectPullRequestChangesDependencies = {
  collectDeployChanges: (
    params: CollectDeployChangesOfPullRequestParams,
  ) => Promise<CollectDeployChangesResult>;
  log: LogDriver;
};

export type PullRequestToCollect = {
  eventName: string;
  /** The pull request the report names, from the event or `pull-request-number`. */
  pullRequestNumber: number | undefined;
  /** The workflow's `GITHUB_TOKEN`, only ever sent to the job's own GitHub API. */
  token: string | undefined;
  workspaceId: string;
};

/**
 * The changes of the pull request this deployment builds, as one change:
 * its title, description and changed files, read by the CI SDK from the
 * job's own GitHub API. Undefined, with the reason logged, when the
 * deployment names no single pull request.
 */
export async function collectPullRequestChanges(
  deps: CollectPullRequestChangesDependencies,
  { eventName, pullRequestNumber, token, workspaceId }: PullRequestToCollect,
): Promise<DeploymentChanges | undefined> {
  if (eventName === "merge_group") {
    deps.log.warn(
      "⚠️ A merge group holds several pull requests, so with 'changes: pull-request' the deployment is reported without changes.",
    );
    return undefined;
  }
  if (pullRequestNumber === undefined) {
    deps.log.warn(
      "⚠️ The deployment names no pull request, neither the event nor 'pull-request-number', so with 'changes: pull-request' it's reported without changes.",
    );
    return undefined;
  }
  if (!token) {
    deps.log.warn(
      "⚠️ With 'changes: pull-request', the pull request is read with the GITHUB_TOKEN set in the step's env, and none is set, so the deployment is reported without changes.",
    );
    return undefined;
  }
  const result = await deps.collectDeployChanges({
    pullRequest: { number: pullRequestNumber },
    pullRequests: { token },
    workspaceId,
  });
  // Nothing collected, as when QA Wolf reads the pull request itself, sends no `changes`.
  if (result.outcome === "collected") {
    const { items = [], problems = [] } = result.changes;
    return items.length > 0 || problems.length > 0 ? result.changes : undefined;
  }
  deps.log.warn(
    `⚠️ The deployment is reported without its changes: ${result.message}`,
  );
  return undefined;
}
