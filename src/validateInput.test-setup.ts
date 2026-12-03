import { jest } from "@jest/globals";

export const defaultInputs: Record<string, string> = {
  "base-environment": "",
  branch: "main",
  builds: "",
  "commit-url": "https://github.com/owner/repo/commit/abc",
  "deployment-id": "",
  "deployment-url": "https://example.com",
  environment: "staging",
  "ephemeral-environment": "",
  "pull-request-number": "123",
  "qawolf-api-key": "test-api-key",
  "qawolf-base-url": "https://qawolf.example",
  "send-changes": "",
  service: "",
  sha: "test-sha",
  status: "success",
  variables: JSON.stringify({ key: "value" }),
  "workspace-id": "workspace-1",
};

export const mockGetInput = jest.fn<(name: string) => string>();
export const mockWarning = jest.fn();

export const mockActionsCore = {
  error: jest.fn(),
  getInput: mockGetInput,
  info: jest.fn(),
  warning: mockWarning,
};

export function mockInputs(overrides: Record<string, string> = {}) {
  mockWarning.mockReset();
  mockGetInput.mockImplementation(
    (name) => overrides[name] ?? defaultInputs[name] ?? "",
  );
}
