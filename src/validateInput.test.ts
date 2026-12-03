import { jest } from "@jest/globals";

import { mockContext } from "./extractRelevantDataFromEvent/test-setup.js";
import {
  mockActionsCore,
  mockInputs,
  mockWarning,
} from "./validateInput.test-setup.js";

jest.unstable_mockModule("@actions/github", () => ({ context: mockContext }));
jest.unstable_mockModule("@actions/core", () => mockActionsCore);

const { validateInput } = await import("./validateInput.js");

describe("validateInput", () => {
  it("builds the report from every input", () => {
    mockInputs();
    expect(validateInput(undefined)).toEqual({
      apiKey: "test-api-key",
      isValid: true,
      providerDeploymentId: { discriminator: "staging", kind: "detect" },
      qawolfBaseUrl: "https://qawolf.example",
      report: {
        builds: undefined,
        deployTarget: "https://example.com",
        environment: { name: "staging" },
        environmentVariables: { key: "value" },
        metadata: {
          commitSha: "test-sha",
          commitUrl: "https://github.com/owner/repo/commit/abc",
          pullRequestNumber: 123,
          ref: "main",
          repository: "owner/repo",
        },
        service: undefined,
        status: "success",
        workspaceId: "workspace-1",
      },
      sendChanges: false,
    });
    expect(mockWarning).not.toHaveBeenCalled();
  });

  it("sends changes when send-changes is true", () => {
    mockInputs({ "send-changes": "true" });
    expect(validateInput(undefined)).toMatchObject({ sendChanges: true });
  });

  it("falls back to the event data and the default base url", () => {
    mockInputs({
      branch: "",
      "commit-url": "",
      "pull-request-number": "",
      "qawolf-base-url": "",
      sha: "",
    });
    const result = validateInput({
      branch: "feature/branch",
      commitUrl: "https://github.com/owner/repo/commit/def",
      pullRequestNumber: 456,
      sha: "def",
    });
    if (!result.isValid) throw Error(result.error);

    expect(result.qawolfBaseUrl).toEqual("https://app.qawolf.com");
    expect(result.report.metadata).toEqual({
      commitSha: "def",
      commitUrl: "https://github.com/owner/repo/commit/def",
      pullRequestNumber: 456,
      ref: "feature/branch",
      repository: "owner/repo",
    });
  });

  it("leaves the metadata the event does not carry undefined", () => {
    mockInputs({
      branch: "",
      "commit-url": "",
      "deployment-url": "",
      "pull-request-number": "",
      sha: "",
      variables: "",
    });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report).toEqual({
      builds: undefined,
      deployTarget: undefined,
      environment: { name: "staging" },
      environmentVariables: undefined,
      metadata: {
        commitSha: undefined,
        commitUrl: undefined,
        pullRequestNumber: undefined,
        ref: undefined,
        repository: "owner/repo",
      },
      service: undefined,
      status: "success",
      workspaceId: "workspace-1",
    });
  });

  it("requests an ephemeral environment with its base", () => {
    mockInputs({
      "base-environment": "staging",
      environment: "pr-123",
      "ephemeral-environment": "true",
    });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.environment).toEqual({
      baseEphemeralEnvironment: "staging",
      ephemeral: true,
      name: "pr-123",
    });
  });

  it("derives the per-pull-request environment when none is named", () => {
    mockInputs({ environment: "", "pull-request-number": "77" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.environment).toEqual({
      baseEphemeralEnvironment: undefined,
      ephemeral: true,
      name: "owner-repo-pr-77",
    });
    expect(result.providerDeploymentId).toEqual({
      discriminator: "owner-repo-pr-77",
      kind: "detect",
    });
  });

  it("reports the deployed service", () => {
    mockInputs({ service: "android" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.service).toEqual("android");
  });

  it("reports the builds split on commas, newlines and spaces", () => {
    mockInputs({ builds: "build_1,build_2\nbuild_3 build_4, \n build_5\n" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.builds).toEqual([
      "build_1",
      "build_2",
      "build_3",
      "build_4",
      "build_5",
    ]);
  });

  it("reports a build listed twice once", () => {
    mockInputs({ builds: "build_1\nbuild_2,build_1" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.builds).toEqual(["build_1", "build_2"]);
  });

  it("omits the builds when the input is empty or only separators", () => {
    mockInputs({ builds: " , \n" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.builds).toBeUndefined();
  });

  it("takes an explicit deployment id over detection", () => {
    mockInputs({ "deployment-id": "vercel_dpl_123" });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.providerDeploymentId).toEqual({
      id: "vercel_dpl_123",
      kind: "explicit",
    });
  });
});
