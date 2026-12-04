import { createHash } from "node:crypto";

import type {
  DeploymentChanges,
  DetectedProviderDeploymentId,
  DetectProviderDeploymentIdOptions,
  LogDriver,
  ReportDeploymentParams,
  ReportDeploymentResult,
  ReportedDeployment,
} from "@qawolf/ci-sdk";
import { stringifyUnknown } from "@qawolf/ci-utils";

import type { ChangesToSend } from "./changesInput.js";
import type { ValidatedInput } from "./validateInput.js";

export type Dependencies = {
  /** Resolves when collecting the changes has taken too long; the deployment is then reported without them. */
  changesDeadline: () => Promise<void>;
  /** Only called when changes are asked for; a throw is logged and the deployment is reported without changes. */
  collectChanges: (
    changes: Exclude<ChangesToSend, "none">,
  ) => Promise<DeploymentChanges | undefined>;
  detectProviderDeploymentId: (
    options: DetectProviderDeploymentIdOptions,
  ) => DetectedProviderDeploymentId;
  log: LogDriver;
  reportStatus: (
    params: ReportDeploymentParams,
  ) => Promise<ReportDeploymentResult>;
};

export type ActionOutcome =
  | { deployment: ReportedDeployment; outcome: "reported" }
  | { message: string; outcome: "failed" };

function failed(message: string): ActionOutcome {
  return { message, outcome: "failed" };
}

function describeReportFailure(
  result: Exclude<ReportDeploymentResult, { outcome: "reported" }>,
): string {
  const message =
    "message" in result && result.message ? `: ${result.message}` : "";
  switch (result.outcome) {
    case "conflict":
    case "invalid-request":
    case "not-found":
    case "unauthorized":
      return `QA Wolf refused the deployment report (${result.outcome})${message}.`;
    case "invalid-response-body":
      return "QA Wolf answered the deployment report with a body this action does not understand. Update the action.";
    case "network-error":
      return "Failed to reach the QA Wolf API while reporting the deployment.";
    case "server-error":
    case "unexpected-status":
      return `QA Wolf answered the deployment report with HTTP status ${result.httpStatus}${message}.`;
  }
}

// The API caps providerDeploymentId at 255 characters, which an environment
// name of its own maximum length exceeds once the run, attempt and job are
// prefixed to it.
const maxProviderDeploymentIdLength = 255;

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function resolveProviderDeploymentId(
  source: ValidatedInput["providerDeploymentId"],
  deps: Dependencies,
): string | { error: string } {
  if (source.kind === "explicit") return source.id;
  const detected = deps.detectProviderDeploymentId({
    discriminator: source.discriminator,
  });
  switch (detected.outcome) {
    case "detected": {
      if (detected.id.length <= maxProviderDeploymentIdLength)
        return detected.id;
      // A digest of the name still tells apart two environments one job
      // deploys, which is all the discriminator is there for.
      const shortened = deps.detectProviderDeploymentId({
        discriminator: digest(source.discriminator),
      });
      if (
        shortened.outcome !== "detected" ||
        shortened.id.length > maxProviderDeploymentIdLength
      ) {
        return {
          error:
            "Could not derive a deployment id of at most 255 characters because this job's own identifiers are longer than that. Set the 'deployment-id' input instead.",
        };
      }
      return shortened.id;
    }
    case "missing-variables":
      return {
        error: `Could not derive a deployment id because the ${detected.missingVariables.join(", ")} environment variable(s) are not set. Set the 'deployment-id' input instead.`,
      };
    case "unsupported":
      return {
        error:
          "Could not derive a deployment id because this does not look like a GitHub Actions job. Set the 'deployment-id' input instead.",
      };
  }
}

async function changesToSend(
  input: ValidatedInput,
  deps: Dependencies,
): Promise<DeploymentChanges | undefined> {
  if (input.changes === "none") return undefined;
  try {
    const timedOut = deps.changesDeadline().then(() => "timed-out" as const);
    const collected = await Promise.race([
      deps.collectChanges(input.changes),
      timedOut,
    ]);
    if (collected !== "timed-out") return collected;
    deps.log.warn(
      "⚠️ Collecting this deployment's changes took too long, so it's reported without them.",
    );
    return undefined;
  } catch (error) {
    deps.log.warn(
      `⚠️ Couldn't collect this deployment's changes, so it's reported without them: ${stringifyUnknown(error) ?? "unknown error"}`,
    );
    return undefined;
  }
}

export async function runAction(
  input: ValidatedInput,
  deps: Dependencies,
): Promise<ActionOutcome> {
  const providerDeploymentId = resolveProviderDeploymentId(
    input.providerDeploymentId,
    deps,
  );
  if (typeof providerDeploymentId !== "string")
    return failed(providerDeploymentId.error);

  const changes = await changesToSend(input, deps);
  deps.log.info(
    `Reporting deployment ${providerDeploymentId} as ${input.report.status} to QA Wolf.`,
  );
  const report = { ...input.report, providerDeploymentId };
  const first = await deps.reportStatus(
    changes ? { ...report, changes } : report,
  );
  // A refused report with changes is sent again without them, in case they're why.
  const refusedChanges = changes && first.outcome === "invalid-request";
  if (refusedChanges) {
    deps.log.warn(
      `⚠️ QA Wolf refused the report${first.message ? ` (${first.message})` : ""}; sending it again without changes.`,
    );
  }
  const result = refusedChanges ? await deps.reportStatus(report) : first;
  if (result.outcome !== "reported")
    return failed(describeReportFailure(result));

  return { deployment: result.deployment, outcome: "reported" };
}
