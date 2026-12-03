import type { ReportDeploymentParams } from "@qawolf/ci-sdk";

import { optionalInput } from "./optionalInput.js";
import { pullRequestEnvironmentAlias } from "./pullRequestEnvironmentAlias.js";

type Environment = NonNullable<ReportDeploymentParams["environment"]>;
export type NamedEnvironment = Extract<Environment, { name: string }>;

/**
 * Answers the environment to report into. Without an `environment` input the
 * deployment is taken to be the pull request's own, so the environment is the
 * per-pull-request one QA Wolf names after the repository and the number.
 */
export function resolveEnvironment({
  owner,
  pullRequestNumber,
  repository,
}: {
  owner: string;
  pullRequestNumber: number | undefined;
  repository: string;
}): NamedEnvironment | { error: string } {
  const name = optionalInput("environment");
  const baseEphemeralEnvironment = optionalInput("base-environment");

  if (name) {
    const ephemeral = optionalInput("ephemeral-environment") === "true";
    if (baseEphemeralEnvironment && !ephemeral) {
      return {
        error:
          "'base-environment' input is only valid when 'ephemeral-environment' is true",
      };
    }
    return ephemeral
      ? { baseEphemeralEnvironment, ephemeral: true, name }
      : { name };
  }

  if (pullRequestNumber === undefined) {
    return {
      error:
        "'environment' input is required when the event carries no pull request",
    };
  }

  return {
    baseEphemeralEnvironment,
    ephemeral: true,
    name: pullRequestEnvironmentAlias({ owner, pullRequestNumber, repository }),
  };
}
