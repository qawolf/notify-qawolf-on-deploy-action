import { jest } from "@jest/globals";

import { mockActionsCore, mockInputs } from "./validateInput.test-setup.js";

jest.unstable_mockModule("@actions/core", () => mockActionsCore);

const { resolveEnvironment } = await import("./resolveEnvironment.js");

const repositoryContext = { owner: "QAWolf", repository: "Platform" };

describe("resolveEnvironment", () => {
  it("takes the explicit environment name over the pull request", () => {
    mockInputs({ environment: "staging" });

    expect(
      resolveEnvironment({ ...repositoryContext, pullRequestNumber: 123 }),
    ).toEqual({ name: "staging" });
  });

  it("keeps an explicit name long-lived even alongside a base environment", () => {
    mockInputs({ "base-environment": "staging", environment: "staging" });

    expect(
      resolveEnvironment({ ...repositoryContext, pullRequestNumber: 123 }),
    ).toEqual({
      error:
        "'base-environment' input is only valid when 'ephemeral-environment' is true",
    });
  });

  it("derives the per-pull-request environment when none is named", () => {
    mockInputs({ environment: "" });

    expect(
      resolveEnvironment({ ...repositoryContext, pullRequestNumber: 123 }),
    ).toEqual({
      baseEphemeralEnvironment: undefined,
      ephemeral: true,
      name: "qawolf-platform-pr-123",
    });
  });

  it("copies the derived environment from the base environment input", () => {
    mockInputs({ "base-environment": "staging", environment: "" });

    expect(
      resolveEnvironment({ ...repositoryContext, pullRequestNumber: 123 }),
    ).toEqual({
      baseEphemeralEnvironment: "staging",
      ephemeral: true,
      name: "qawolf-platform-pr-123",
    });
  });

  it("asks for an environment when the event carries no pull request", () => {
    mockInputs({ environment: "" });

    expect(
      resolveEnvironment({
        ...repositoryContext,
        pullRequestNumber: undefined,
      }),
    ).toEqual({
      error:
        "'environment' input is required when the event carries no pull request",
    });
  });
});
