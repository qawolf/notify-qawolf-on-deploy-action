import * as github from "@actions/github";
import { z } from "zod";

import type { ReportDeploymentParams } from "@qawolf/ci-sdk";
import { jsonEnvironmentVariablesSchema } from "@qawolf/ci-utils";

import type { RelevantEventData } from "./extractRelevantDataFromEvent/index.js";
import { optionalInput } from "./optionalInput.js";
import {
  type NamedEnvironment,
  resolveEnvironment,
} from "./resolveEnvironment.js";
import { urlSchema } from "./types.js";

const defaultQawolfBaseUrl = "https://app.qawolf.com";

const deploymentStatusSchema = z.enum([
  "pending",
  "success",
  "failure",
  "inactive",
]);

const pullRequestNumberSchema = z.coerce.number().int().positive();

const maxBuilds = 20;

function parseBuildIds(input: string | undefined): string[] {
  if (!input) return [];
  return [...new Set(input.split(/[\s,]+/).filter(Boolean))];
}

export type ProviderDeploymentIdSource =
  | { id: string; kind: "explicit" }
  | { discriminator: string; kind: "detect" };

export type ValidatedInput = {
  apiKey: string;
  providerDeploymentId: ProviderDeploymentIdSource;
  qawolfBaseUrl: string;
  report: Omit<
    ReportDeploymentParams,
    "environment" | "providerDeploymentId"
  > & {
    environment: NamedEnvironment;
  };
  sendChanges: boolean;
};

export type ValidationResult =
  | ({ isValid: true } & ValidatedInput)
  | { error: string; isValid: false };

function invalid(error: string): ValidationResult {
  return { error, isValid: false };
}

export function validateInput(
  relevantEventData: RelevantEventData | undefined,
): ValidationResult {
  const apiKey = optionalInput("qawolf-api-key");
  if (!apiKey) return invalid("'qawolf-api-key' input is required");
  const workspaceId = optionalInput("workspace-id");
  if (!workspaceId) return invalid("'workspace-id' input is required");
  if (optionalInput("deployment-type")) {
    return invalid(
      "'deployment-type' is no longer supported. It named a legacy deployment type; use 'environment' to name the QA Wolf environment that was deployed.",
    );
  }

  const status = deploymentStatusSchema.safeParse(
    optionalInput("status") ?? "success",
  );
  if (!status.success) {
    return invalid(
      "'status' input must be one of pending, success, failure or inactive",
    );
  }

  const qawolfBaseUrl = urlSchema.safeParse(
    optionalInput("qawolf-base-url") ?? defaultQawolfBaseUrl,
  );
  if (!qawolfBaseUrl.success)
    return invalid("'qawolf-base-url' input must be a valid URL");

  const deploymentUrlInput = optionalInput("deployment-url");
  const deploymentUrl = deploymentUrlInput
    ? urlSchema.safeParse(deploymentUrlInput)
    : undefined;
  if (deploymentUrl && !deploymentUrl.success)
    return invalid("'deployment-url' input must be a valid URL");

  const commitUrlInput =
    optionalInput("commit-url") ?? relevantEventData?.commitUrl;
  const commitUrl = commitUrlInput
    ? urlSchema.safeParse(commitUrlInput)
    : undefined;
  if (commitUrl && !commitUrl.success)
    return invalid("'commit-url' input must be a valid URL");

  const pullRequestNumberInput =
    optionalInput("pull-request-number") ??
    relevantEventData?.pullRequestNumber;
  const pullRequestNumber =
    pullRequestNumberInput === undefined
      ? undefined
      : pullRequestNumberSchema.safeParse(pullRequestNumberInput);
  if (pullRequestNumber && !pullRequestNumber.success)
    return invalid("'pull-request-number' input must be a positive integer");

  const variablesInput = optionalInput("variables");
  const environmentVariables = variablesInput
    ? jsonEnvironmentVariablesSchema.safeParse(variablesInput)
    : undefined;
  if (environmentVariables && !environmentVariables.success)
    return invalid("'variables' input must be a valid JSON string");

  const buildIds = parseBuildIds(optionalInput("builds"));
  if (buildIds.length > maxBuilds) {
    return invalid(
      `'builds' input lists ${buildIds.length} builds, but a deployment takes at most ${maxBuilds}`,
    );
  }

  const sendChanges = optionalInput("send-changes") ?? "false";
  if (sendChanges !== "true" && sendChanges !== "false")
    return invalid("'send-changes' input must be true or false");

  const { owner, repo } = github.context.repo;
  const environment = resolveEnvironment({
    owner,
    pullRequestNumber: pullRequestNumber?.data,
    repository: repo,
  });
  if ("error" in environment) return invalid(environment.error);

  const explicitDeploymentId = optionalInput("deployment-id");
  // The environment joins the id so that two steps of one job, each deploying
  // a different environment, do not report into one deployment.
  const providerDeploymentId: ProviderDeploymentIdSource = explicitDeploymentId
    ? { id: explicitDeploymentId, kind: "explicit" }
    : { discriminator: environment.name, kind: "detect" };

  return {
    apiKey,
    isValid: true,
    providerDeploymentId,
    qawolfBaseUrl: qawolfBaseUrl.data,
    report: {
      builds: buildIds.length > 0 ? buildIds : undefined,
      deployTarget: deploymentUrl?.data,
      environment,
      environmentVariables: environmentVariables?.data,
      metadata: {
        commitSha: optionalInput("sha") ?? relevantEventData?.sha,
        commitUrl: commitUrl?.data,
        pullRequestNumber: pullRequestNumber?.data,
        ref: optionalInput("branch") ?? relevantEventData?.branch,
        repository: `${owner}/${repo}`,
      },
      service: optionalInput("service"),
      status: status.data,
      workspaceId,
    },
    sendChanges: sendChanges === "true",
  };
}
