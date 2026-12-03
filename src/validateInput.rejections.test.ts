import { jest } from "@jest/globals";

import { mockContext } from "./extractRelevantDataFromEvent/test-setup.js";
import { mockActionsCore, mockInputs } from "./validateInput.test-setup.js";

jest.unstable_mockModule("@actions/github", () => ({ context: mockContext }));
jest.unstable_mockModule("@actions/core", () => mockActionsCore);

const { validateInput } = await import("./validateInput.js");

function expectRejection(overrides: Record<string, string>, error: string) {
  mockInputs(overrides);
  expect(validateInput(undefined)).toEqual({ error, isValid: false });
}

describe("validateInput rejections", () => {
  it("requires the api key and the workspace id", () => {
    expectRejection(
      { "qawolf-api-key": "" },
      "'qawolf-api-key' input is required",
    );
    expectRejection({ "workspace-id": "" }, "'workspace-id' input is required");
  });

  it("requires an environment when nothing names a pull request", () => {
    expectRejection(
      { environment: "", "pull-request-number": "" },
      "'environment' input is required when the event carries no pull request",
    );
  });

  it("rejects a send-changes that isn't true or false", () => {
    expectRejection(
      { "send-changes": "yes" },
      "'send-changes' input must be true or false",
    );
  });

  it("rejects the removed deployment-type input", () => {
    expectRejection(
      { "deployment-type": "production", environment: "" },
      "'deployment-type' is no longer supported. It named a legacy deployment type; use 'environment' to name the QA Wolf environment that was deployed.",
    );
  });

  it("rejects base-environment without ephemeral-environment", () => {
    expectRejection(
      { "base-environment": "staging" },
      "'base-environment' input is only valid when 'ephemeral-environment' is true",
    );
  });

  it("rejects more than 20 distinct builds", () => {
    const builds = Array.from({ length: 21 }, (_, index) => `build_${index}`);
    expectRejection(
      { builds: builds.join("\n") },
      "'builds' input lists 21 builds, but a deployment takes at most 20",
    );
  });

  it("accepts 20 builds, counting a repeated one once", () => {
    const builds = Array.from({ length: 20 }, (_, index) => `build_${index}`);
    mockInputs({ builds: [...builds, "build_0"].join(",") });
    const result = validateInput(undefined);
    if (!result.isValid) throw Error(result.error);

    expect(result.report.builds).toEqual(builds);
  });

  it("rejects an unknown status", () => {
    expectRejection(
      { status: "deployed" },
      "'status' input must be one of pending, success, failure or inactive",
    );
  });

  it("rejects malformed urls", () => {
    expectRejection(
      { "deployment-url": "invalid-url" },
      "'deployment-url' input must be a valid URL",
    );
    expectRejection(
      { "commit-url": "invalid-url" },
      "'commit-url' input must be a valid URL",
    );
    expectRejection(
      { "qawolf-base-url": "invalid-url" },
      "'qawolf-base-url' input must be a valid URL",
    );
  });

  it("rejects a pull request number that is not a positive integer", () => {
    expectRejection(
      { "pull-request-number": "twelve" },
      "'pull-request-number' input must be a positive integer",
    );
    expectRejection(
      { "pull-request-number": "0" },
      "'pull-request-number' input must be a positive integer",
    );
  });

  it("rejects variables that are not a JSON object of strings", () => {
    expectRejection(
      { variables: "{not json" },
      "'variables' input must be a valid JSON string",
    );
  });
});
