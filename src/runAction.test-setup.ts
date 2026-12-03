import { jest } from "@jest/globals";

import type { Dependencies } from "./runAction.js";
import type { ValidatedInput } from "./validateInput.js";

export const input: ValidatedInput = {
  apiKey: "api-key",
  providerDeploymentId: { discriminator: "staging", kind: "detect" },
  qawolfBaseUrl: "https://qawolf.example",
  report: {
    environment: { name: "staging" },
    metadata: { commitSha: "abc", repository: "owner/repo" },
    status: "success",
    workspaceId: "workspace-1",
  },
  sendChanges: false,
};

export const deployment = {
  id: "deployment-1",
  status: "success",
  url: "https://qawolf.example/acme/environments/env/runs",
} as const;

export function makeDependencies() {
  const deps = {
    changesDeadline: jest.fn<Dependencies["changesDeadline"]>(
      () => new Promise<void>(() => undefined),
    ),
    collectChanges: jest.fn<Dependencies["collectChanges"]>(
      async () => undefined,
    ),
    detectProviderDeploymentId: jest.fn<
      Dependencies["detectProviderDeploymentId"]
    >(() => ({
      ci: "github",
      id: "18273645-2-deploy:staging",
      outcome: "detected",
    })),
    log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
    reportStatus: jest.fn<Dependencies["reportStatus"]>(async () => ({
      deployment,
      outcome: "reported",
    })),
  };
  return deps;
}
