import { jest } from "@jest/globals";

import type { Dependencies } from "./runAction.js";
import { runAction } from "./runAction.js";
import type { ValidatedInput } from "./validateInput.js";

const input: ValidatedInput = {
  apiKey: "api-key",
  providerDeploymentId: { discriminator: "staging", kind: "detect" },
  qawolfBaseUrl: "https://qawolf.example",
  report: {
    environment: { name: "staging" },
    metadata: { commitSha: "abc", repository: "owner/repo" },
    status: "success",
    workspaceId: "workspace-1",
  },
};

const deployment = {
  id: "deployment-1",
  status: "success",
  url: "https://qawolf.example/acme/environments/env/runs",
} as const;

function makeDependencies() {
  const deps = {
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

describe("runAction", () => {
  it("reports the deployment under the detected id", async () => {
    const deps = makeDependencies();

    await expect(runAction(input, deps)).resolves.toEqual({
      deployment,
      outcome: "reported",
    });
    expect(deps.detectProviderDeploymentId).toHaveBeenCalledWith({
      discriminator: "staging",
    });
    expect(deps.reportStatus).toHaveBeenCalledWith({
      ...input.report,
      providerDeploymentId: "18273645-2-deploy:staging",
    });
  });

  it("reports the builds of the deployment", async () => {
    const deps = makeDependencies();

    await runAction(
      { ...input, report: { ...input.report, builds: ["build_1", "build_2"] } },
      deps,
    );

    expect(deps.reportStatus).toHaveBeenCalledWith(
      expect.objectContaining({ builds: ["build_1", "build_2"] }),
    );
  });

  it("sends no builds when the report has none", async () => {
    const deps = makeDependencies();

    await runAction(input, deps);

    expect(deps.reportStatus.mock.calls[0]?.[0]).not.toHaveProperty("builds");
  });

  it("uses an explicit deployment id without detection", async () => {
    const deps = makeDependencies();

    await runAction(
      {
        ...input,
        providerDeploymentId: { id: "vercel_dpl_123", kind: "explicit" },
      },
      deps,
    );

    expect(deps.detectProviderDeploymentId).not.toHaveBeenCalled();
    expect(deps.reportStatus).toHaveBeenCalledWith(
      expect.objectContaining({ providerDeploymentId: "vercel_dpl_123" }),
    );
  });

  it("shortens a derived id that would exceed the API's 255 characters", async () => {
    const deps = makeDependencies();
    deps.detectProviderDeploymentId.mockImplementation(({ discriminator }) => ({
      ci: "github",
      id: `18273645-2-deploy:${discriminator}`,
      outcome: "detected",
    }));
    const longName = "a".repeat(255);

    await runAction(
      {
        ...input,
        providerDeploymentId: { discriminator: longName, kind: "detect" },
      },
      deps,
    );

    const reported = deps.reportStatus.mock.calls[0]?.[0].providerDeploymentId;
    expect(reported).toMatch(/^18273645-2-deploy:[0-9a-f]{16}$/);
  });

  it("derives distinct ids for two long environment names", async () => {
    const deps = makeDependencies();
    deps.detectProviderDeploymentId.mockImplementation(({ discriminator }) => ({
      ci: "github",
      id: `18273645-2-deploy:${discriminator}`,
      outcome: "detected",
    }));
    const firstName = `${"a".repeat(254)}1`;
    const secondName = `${"a".repeat(254)}2`;

    await runAction(
      {
        ...input,
        providerDeploymentId: { discriminator: firstName, kind: "detect" },
      },
      deps,
    );
    await runAction(
      {
        ...input,
        providerDeploymentId: { discriminator: secondName, kind: "detect" },
      },
      deps,
    );

    const [first, second] = deps.reportStatus.mock.calls.map(
      (call) => call[0].providerDeploymentId,
    );
    expect(first).not.toEqual(second);
  });

  it("fails when no deployment id can be derived", async () => {
    const deps = makeDependencies();
    deps.detectProviderDeploymentId.mockReturnValueOnce({
      ci: "github",
      missingVariables: ["GITHUB_RUN_ATTEMPT"],
      outcome: "missing-variables",
    });

    await expect(runAction(input, deps)).resolves.toEqual({
      message:
        "Could not derive a deployment id because the GITHUB_RUN_ATTEMPT environment variable(s) are not set. Set the 'deployment-id' input instead.",
      outcome: "failed",
    });
    expect(deps.reportStatus).not.toHaveBeenCalled();
  });

  it("fails with the server's explanation when the report is refused", async () => {
    const deps = makeDependencies();
    deps.reportStatus.mockResolvedValueOnce({
      message:
        "deployTarget is required when environment.name names no existing environment",
      outcome: "invalid-request",
    });

    await expect(runAction(input, deps)).resolves.toEqual({
      message:
        "QA Wolf refused the deployment report (invalid-request): deployTarget is required when environment.name names no existing environment.",
      outcome: "failed",
    });
  });
});
