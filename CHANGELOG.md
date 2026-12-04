## v3.4.0

- New input `changes`, which picks the changes sent with the report: `none` (the default), `since-last-deploy`, or `pull-request`. With `pull-request`, the action sends the pull request this deployment builds as one change, its title, description and changed files, from the first deployment on. That fits pull request builds deployed into their own environment, where there's no earlier deployment to compare with. It reads the pull request through your GitHub server's API with the workflow's `GITHUB_TOKEN`, from the event or `pull-request-number`. When the deployment names no single pull request, such as on a `merge_group` event, it's reported without changes and the log says why. See [sending the deployment's changes](./README.md#sending-the-deployments-changes).
- `send-changes` is deprecated. Replace `send-changes: true` with `changes: since-last-deploy`, which sends the same changes. On pull request builds, use `changes: pull-request`. `send-changes: true` keeps working, with a warning, and setting it together with `changes` is rejected.
- Workflows that set neither input work exactly as before.

## v3.3.0

- New input `send-changes`. Set it to `true` and the action sends the deployment's changes, the commits and pull requests it ships, so QA Wolf can pick the flows that test what changed, even for commits pushed straight to a branch or repositories its code host integration doesn't read. It compares the commit QA Wolf last saw deployed to the environment with the deployed one through your GitHub server's API, using the workflow's `GITHUB_TOKEN`, so it needs no checkout. When it can't compare, it sends the commits the `push` event lists. A problem collecting the changes never fails the step: the deployment is still reported, without them. It defaults to `false`, so workflows that don't set it work exactly as before. See [sending the deployment's changes](./README.md#sending-the-deployments-changes).

## v3.2.0

- New input `builds`, the ids of the builds this deployment ships, separated by newlines or commas, such as the `build-id` output of `qawolf/upload-build-action`. The runs the deployment starts install them, and a later upload to the environment does not change that. A report that omits it keeps the builds stored by earlier reports of the same deployment.

## v3.1.0

- New input `service`, which names the application this deployment deployed, such as `android` or `ios`, when several of them deploy into one environment. A trigger matches it with a service pattern. A report that omits it keeps the value stored by earlier reports of the same deployment.

## v3.0.0

The action now reports deployments through the public `deployment.reportStatus` API, which is what QA Wolf triggers evaluate. `v2` keeps reporting through the legacy deploy webhook, which only legacy triggers see. Read the [upgrade guide](./README.md#upgrading-from-v2) before bumping.

Breaking changes:

- **Your workspace needs triggers before you upgrade.** A deployment reported by `v3` is evaluated by your workspace's triggers, never by legacy triggers, and a deployment is evaluated only once. A workspace that upgrades before creating its triggers gets no runs, and the step still passes, because reporting a deployment nothing matches is not an error.
- New required input `workspace-id`.
- New input `environment`, the name or alias of the deployed QA Wolf environment. Omit it on a pull request event and the action reports into an ephemeral environment named after the repository and the pull request number, such as `acme-shop-pr-123`, which is the name QA Wolf's legacy pull request testing used, so existing pull request environments are reused. It is required when the event carries no pull request.
- Removed input `deployment-type`. It named a legacy deployment type, which the public API has no notion of. Rename it to `environment` and check the value: `environment` names an environment, and a name that matches none creates one, so an old deployment type carried across unchanged can create an environment you did not intend. The action rejects `deployment-type` rather than guessing.
- Removed output `run-id`. Runs are started asynchronously after the report, so there is no run id to return. The new outputs are `deployment-id` and `deployment-url`. A workflow that polls the CI greenlight status with `run-id` must stay on `v2` until a replacement wait step ships.
- Removed the undeclared output `environment-id`.
- Removed input `deduplication-key`. Reports that share a deployment id update one deployment, and the action derives that id from the workflow run, attempt, job and environment, so a re-run of a job reports a new deployment.
- The action fails, instead of passing with a message, when QA Wolf refuses the report.

New inputs: `status`, `base-environment` and `deployment-id`. `qawolf-base-url` now defaults to `https://app.qawolf.com`.

## v2.0.1

- Fix the `ephemeral-environment` input being ignored. Ephemeral deployments are now notified as ephemeral instead of as a regular GitHub deployment, and `deployment-url` is required when `ephemeral-environment` is `true`.

## v2.0.0

- The action now runs on Node 24.

## v1.2.1

- Allow `ephemeral-environment` as a valid input param

## v1.2.0

- Don't guess a recent PR number based on SHA for non-PR events

## v1.1.5

- Allow `pull-request-number` as a valid input param

## v1.1.4

- Fix a problem where the `sha` passed in via `merge_group` events was wrong, causing commit checks to never complete

## v1.1.3

- Update README.md to include `deployment_type` examples

## v1.1.2

- Correct code sample in README where `GITHUB_TOKEN` is being passed as a `secrets` instead of an `env`

## v1.1.1

- Improve logging to facilitate debugging

## v1.1.0

- Expose an `eventId` on errors
- Output the `environmentId` on `attemptNotifyDeploy`

## v1.0.4

- Extract information from Github Event and send it to `attemptNotifyDeploy`

## v1.0.3

- Add `qawolf-base-url` optional input

## v1.0.2

- Fix action name on documentation

## v1.0.1

- Fix build problem and add branding

## v1.0.0

- Initial version
