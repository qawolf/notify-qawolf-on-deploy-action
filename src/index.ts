import * as core from "@actions/core";
import * as github from "@actions/github";

import { detectProviderDeploymentId, makeQaWolfSdk } from "@qawolf/ci-sdk";
import { coreLogDriver, stringifyUnknown } from "@qawolf/ci-utils";

import packageJson from "../package.json" with { type: "json" };

import { extractRelevantDataFromEvent } from "./extractRelevantDataFromEvent/index.js";
import { runAction } from "./runAction.js";
import { validateInput } from "./validateInput.js";

async function runGitHubAction() {
  core.debug("Extracting relevant event data.");
  const relevantEventData = await extractRelevantDataFromEvent(github.context);
  core.debug(`Relevant event data: ${JSON.stringify(relevantEventData)}`);
  core.debug("Validating input.");
  const validationResult = validateInput(relevantEventData);
  if (!validationResult.isValid) {
    core.setFailed(`Action input is invalid: ${validationResult.error}`);
    return;
  }
  const { apiKey, qawolfBaseUrl } = validationResult;
  const userAgent = `notify-qawolf-on-deploy-action/${packageJson.version}`;
  const { deployment } = makeQaWolfSdk(
    { apiKey, serviceBase: qawolfBaseUrl, userAgent },
    { log: coreLogDriver },
  );

  const outcome = await runAction(validationResult, {
    detectProviderDeploymentId,
    log: coreLogDriver,
    reportStatus: deployment.reportStatus,
  });
  if (outcome.outcome === "failed") {
    core.setFailed(outcome.message);
    return;
  }
  core.info(
    `QA Wolf reported deployment ${outcome.deployment.id}. Triggers are evaluated after this step returns; any runs it starts show up on the environment's runs page: ${outcome.deployment.url}`,
  );
  core.setOutput("deployment-id", outcome.deployment.id);
  core.setOutput("deployment-url", outcome.deployment.url);
}

runGitHubAction().catch((error) => {
  core.setFailed(
    `Action failed with reason: ${stringifyUnknown(error) ?? "Unknown error"}`,
  );
});
