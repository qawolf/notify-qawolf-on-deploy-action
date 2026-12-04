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

describe("validateInput › changes", () => {
  it("sends no changes when neither changes nor send-changes is set", () => {
    mockInputs();

    expect(validateInput(undefined)).toMatchObject({ changes: "none" });
  });

  it.each(["none", "since-last-deploy", "pull-request"])(
    "takes changes: %s",
    (changes) => {
      mockInputs({ changes });

      expect(validateInput(undefined)).toMatchObject({ changes });
      expect(mockWarning).not.toHaveBeenCalled();
    },
  );

  it("reads send-changes: true as since-last-deploy, with a deprecation warning", () => {
    mockInputs({ "send-changes": "true" });

    expect(validateInput(undefined)).toMatchObject({
      changes: "since-last-deploy",
    });
    expect(mockWarning).toHaveBeenCalledWith(
      expect.stringContaining("changes: since-last-deploy"),
    );
  });

  it("takes changes next to send-changes: false", () => {
    mockInputs({ changes: "pull-request", "send-changes": "false" });

    expect(validateInput(undefined)).toMatchObject({ changes: "pull-request" });
  });

  it("rejects send-changes: true together with changes", () => {
    mockInputs({ changes: "pull-request", "send-changes": "true" });

    expect(validateInput(undefined)).toEqual({
      error:
        "'send-changes' is the deprecated name of 'changes: since-last-deploy'; set only 'changes'",
      isValid: false,
    });
  });

  it("rejects an unknown changes value", () => {
    mockInputs({ changes: "all" });

    expect(validateInput(undefined)).toEqual({
      error:
        "'changes' input must be one of none, since-last-deploy or pull-request",
      isValid: false,
    });
  });
});
