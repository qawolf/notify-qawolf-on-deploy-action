import { jest } from "@jest/globals";

import type { CollectDeployChangesResult } from "@qawolf/ci-sdk";

import type {
  CollectChangesDependencies,
  DeploymentToCollect,
} from "./collectChanges.js";

export const apiUrl = "https://api.github.com";

export const gitHubCommit = (sha: string, parent: string, message: string) => ({
  commit: { message },
  parents: [{ sha: parent }],
  sha,
});

/** A compare of `base...head` where `head` merged a pull request onto `base`. */
export const comparison = {
  commits: [
    gitHubCommit("feature1", "base", "Add the cart page"),
    gitHubCommit(
      "merge1",
      "base",
      "Merge pull request #7 from acme/cart\n\nAdd a cart",
    ),
    gitHubCommit("head", "merge1", "Fix the checkout total"),
  ],
  status: "ahead",
  total_commits: 3,
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status,
  });

/** GitHub answering the compare and each commit's files. */
export function makeGitHub(
  answer: (url: URL) => Response = (url) =>
    url.pathname.includes("/compare/")
      ? json(comparison)
      : json({
          commit: { message: "" },
          files: [{ filename: "src/cart.ts" }],
          sha: "x",
        }),
) {
  return jest.fn<typeof fetch>(async (input) => answer(new URL(String(input))));
}

export const deployment: DeploymentToCollect = {
  apiUrl,
  commitSha: "head",
  environmentName: "staging",
  event: { eventName: "workflow_dispatch", payload: {} },
  repository: { name: "storefront", owner: "acme" },
  service: undefined,
  token: "ghs_token",
  userAgent: "notify-qawolf-on-deploy-action/test",
  workspaceId: "workspace-1",
};

export const collected: Extract<
  CollectDeployChangesResult,
  { outcome: "collected" }
> = {
  changes: { items: [{ kind: "commit", sha: "head", title: "Fix" }] },
  coverage: { settingsUrl: undefined, status: "not-covered" },
  outcome: "collected",
  repository: undefined,
};

export function makeDeps(fetch = makeGitHub()) {
  return {
    collectDeployChanges: jest.fn<
      CollectChangesDependencies["collectDeployChanges"]
    >(async () => collected),
    fetch,
    findLastDeployedCommit: jest.fn<
      CollectChangesDependencies["findLastDeployedCommit"]
    >(async () => ({
      commitSha: "base",
      deployedAt: "2026-11-01T00:00:00.000Z",
      deploymentId: "deployment-0",
      outcome: "found",
    })),
    log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
    signal: new AbortController().signal,
  };
}

export const pushEvent = {
  eventName: "push",
  payload: {
    after: "head",
    commits: [
      {
        added: ["src/a.ts"],
        id: "older",
        message: "Add a",
        modified: [],
        removed: [],
      },
      {
        added: [],
        id: "newer",
        message: "Fix b",
        modified: ["src/b.ts"],
        removed: ["src/c.ts"],
      },
    ],
  },
};
