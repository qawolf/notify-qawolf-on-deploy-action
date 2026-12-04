import * as core from "@actions/core";
import * as github from "@actions/github";

import {
  type GitDriver,
  detectProviderDeploymentId,
  makeQaWolfSdk,
} from "@qawolf/ci-sdk";
import { coreLogDriver, stringifyUnknown } from "@qawolf/ci-utils";

import packageJson from "../package.json" with { type: "json" };

import { collectChanges } from "./changes/collectChanges.js";
import { collectPullRequestChanges } from "./changes/collectPullRequestChanges.js";
import { env } from "./env.js";
import { extractRelevantDataFromEvent } from "./extractRelevantDataFromEvent/index.js";
import { runAction } from "./runAction.js";
import { validateInput } from "./validateInput.js";

// Everything collecting the changes asks of QA Wolf and GitHub shares this much time.
const changesBudgetMs = 3 * 60 * 1000;

const refuseGit: GitDriver = async () => ({
  ok: false,
  stderr: "This action reads no clone.",
});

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
    // The action reads no clone, so git never runs in the workspace.
    { git: refuseGit, log: coreLogDriver },
  );
  if (validationResult.changes !== "none" && env.GITHUB_TOKEN)
    core.setSecret(env.GITHUB_TOKEN);
  // Collecting the changes gets its own SDK, whose requests all end at the deadline.
  const collecting = new AbortController();
  const abortable: typeof fetch = (input, init) =>
    fetch(input, {
      ...init,
      signal: init?.signal
        ? AbortSignal.any([init.signal, collecting.signal])
        : collecting.signal,
    });
  const collectingSdk = makeQaWolfSdk(
    { apiKey, serviceBase: qawolfBaseUrl, userAgent },
    { fetch: abortable, git: refuseGit, log: coreLogDriver },
  );
  const { report } = validationResult;

  const outcome = await runAction(validationResult, {
    changesDeadline: () =>
      new Promise((resolve) => {
        setTimeout(() => {
          collecting.abort();
          resolve();
        }, changesBudgetMs).unref();
      }),
    collectChanges: (changes) =>
      changes === "pull-request"
        ? collectPullRequestChanges(
            {
              collectDeployChanges:
                collectingSdk.deployment.collectDeployChanges,
              log: coreLogDriver,
            },
            {
              eventName: github.context.eventName,
              pullRequestNumber: report.metadata?.pullRequestNumber,
              token: env.GITHUB_TOKEN,
              workspaceId: report.workspaceId,
            },
          )
        : collectChanges(
            {
              collectDeployChanges:
                collectingSdk.deployment.collectDeployChanges,
              fetch: abortable,
              findLastDeployedCommit:
                collectingSdk.deployment.findLastDeployedCommit,
              log: coreLogDriver,
              signal: collecting.signal,
            },
            {
              apiUrl: process.env.GITHUB_API_URL,
              commitSha: report.metadata?.commitSha,
              environmentName: report.environment.name,
              event: {
                eventName: github.context.eventName,
                payload: github.context.payload,
              },
              repository: {
                name: github.context.repo.repo,
                owner: github.context.repo.owner,
              },
              service: report.service,
              token: env.GITHUB_TOKEN,
              userAgent,
              workspaceId: report.workspaceId,
            },
          ),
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
