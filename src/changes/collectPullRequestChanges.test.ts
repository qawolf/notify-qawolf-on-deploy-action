import { jest } from "@jest/globals";

import { collected } from "./collectChanges.test-setup.js";
import {
  type CollectPullRequestChangesDependencies,
  collectPullRequestChanges,
} from "./collectPullRequestChanges.js";

function makeDeps() {
  return {
    collectDeployChanges: jest.fn<
      CollectPullRequestChangesDependencies["collectDeployChanges"]
    >(async () => collected),
    log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
  };
}

const pullRequestDeploy = {
  eventName: "pull_request",
  pullRequestNumber: 12,
  token: "ghs_token",
  workspaceId: "workspace-1",
};

describe("collectPullRequestChanges", () => {
  it("collects the deployment's pull request through the SDK with the workflow's token", async () => {
    const deps = makeDeps();

    await expect(
      collectPullRequestChanges(deps, pullRequestDeploy),
    ).resolves.toEqual(collected.changes);
    expect(deps.collectDeployChanges).toHaveBeenCalledWith({
      pullRequest: { number: 12 },
      pullRequests: { token: "ghs_token" },
      workspaceId: "workspace-1",
    });
  });

  it("collects the pull request named by pull-request-number on another event", async () => {
    const deps = makeDeps();

    await collectPullRequestChanges(deps, {
      ...pullRequestDeploy,
      eventName: "workflow_dispatch",
      pullRequestNumber: 34,
    });

    expect(deps.collectDeployChanges).toHaveBeenCalledWith(
      expect.objectContaining({ pullRequest: { number: 34 } }),
    );
  });

  it.each([
    {
      deploy: { ...pullRequestDeploy, pullRequestNumber: undefined },
      name: "names no pull request",
      reason: "names no pull request",
    },
    {
      deploy: { ...pullRequestDeploy, eventName: "merge_group" },
      name: "is a merge group",
      reason: "merge group",
    },
    {
      deploy: { ...pullRequestDeploy, token: undefined },
      name: "has no GITHUB_TOKEN",
      reason: "GITHUB_TOKEN",
    },
  ])(
    "reports without changes, saying why, when the deployment $name",
    async ({ deploy, reason }) => {
      const deps = makeDeps();

      await expect(
        collectPullRequestChanges(deps, deploy),
      ).resolves.toBeUndefined();
      expect(deps.collectDeployChanges).not.toHaveBeenCalled();
      expect(deps.log.warn).toHaveBeenCalledWith(
        expect.stringContaining(reason),
      );
    },
  );

  it("sends no changes when the SDK collected none", async () => {
    const deps = makeDeps();
    deps.collectDeployChanges.mockResolvedValue({
      ...collected,
      changes: { ci: "GitHub Actions", items: [] },
    });

    await expect(
      collectPullRequestChanges(deps, pullRequestDeploy),
    ).resolves.toBeUndefined();
  });

  it("reports without changes when the SDK finds no title", async () => {
    const deps = makeDeps();
    deps.collectDeployChanges.mockResolvedValue({
      coverage: { settingsUrl: undefined, status: "not-covered" },
      message: "Found no title for pull request #12.",
      outcome: "pull-request-unavailable",
      repository: undefined,
    });

    await expect(
      collectPullRequestChanges(deps, pullRequestDeploy),
    ).resolves.toBeUndefined();
    expect(deps.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("Found no title"),
    );
  });
});
