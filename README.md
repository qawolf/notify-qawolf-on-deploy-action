# Notify QA Wolf on Deploy

## Introduction

This action reports a deployment to QA Wolf. QA Wolf evaluates the deployment against your workspace's triggers and starts the runs they ask for. For pull request deployments with a matching trigger, a comment on the pull request follows the runs. Under the hood, this action uses [the `@qawolf/ci-sdk` package](https://www.npmjs.com/package/@qawolf/ci-sdk) and the public `deployment.reportStatus` API.

> ⚠️ **Upgrading from `v2`?** Read [Upgrading from v2](#upgrading-from-v2) first. `v3` reports to a different trigger model, and the order in which you migrate matters.

## Requirements

- Your workspace has at least one unpaused trigger that fires on deployments. Only triggers see deployments reported by this action; legacy triggers do not. With none, the deployment is recorded and no run starts.
- Every `environment` value you send is the name or alias of an environment in that workspace. A value that matches no environment creates one, which then requires `deployment-url`.

## Inputs

### `qawolf-api-key`

**Required**. The QA Wolf API key, which you can find on the application's workspace settings page.

### `workspace-id`

**Required**. The id of the workspace to report into, which you can find on the same settings page. It is not a secret.

### `environment`

The name or alias of the QA Wolf environment that was deployed.

Omit it and the action reports into the pull request's own environment: it derives an ephemeral environment named after the repository and the pull request number, such as `acme-shop-pr-123`, and creates it on the first report. That is the same name QA Wolf's legacy pull request testing used, so a workspace migrating from it keeps its existing pull request environments instead of getting new ones. `base-environment` still applies.

**Required** when the event carries no pull request, such as a `push` to your main branch: there is nothing to name an environment after, and the action fails rather than guess.

### `deployment-url`

The URL of the deployment to be tested. Required when `environment` names an environment that does not exist yet.

### `status`

The deployment lifecycle status: `pending`, `success` (default), `failure` or `inactive`. Only a deployment's first `success` report evaluates triggers. Report `pending` when the deploy starts if you want it visible, and `success` once it is live.

### `ephemeral-environment`

Set to `true` when `environment` names an ephemeral environment QA Wolf should create for this deployment, for example `pr-123`. A name that matches an existing environment keeps that environment.

### `base-environment`

The name or alias of the environment a created ephemeral environment copies from. Only valid with `ephemeral-environment`, or when `environment` is omitted and the per-pull-request environment is derived.

Omit it, or send a value that matches no environment, and QA Wolf copies the environment linked to the pull request's base branch, falling back to the workspace's default base environment when the base branch has none. A value that matches nothing does not fail the step.

### `variables`

JSON-formatted environment variables for the runs this deployment requests. Sending them replaces the values stored by earlier reports of the same deployment; omitting them keeps those values.

### `service`

Which application this deployment deployed, such as `android` or `ios`, when several of them deploy into one environment. A trigger matches it with a service pattern, so it is how a pipeline that ships more than one application separates them when a build is not a place and has no URL to tell it apart.

A report that omits it keeps the value stored by earlier reports of the same deployment.

Two legs that report different services still need different deployment ids to both evaluate triggers, because only a deployment's first `success` report does. See `deployment-id`.

### `builds`

The ids of the builds this deployment ships, separated by newlines or commas. Use the `build-id` output of `qawolf/upload-build-action`. The runs this deployment starts install these builds. Without it, a run installs the newest build of its environment when the suite starts, and an upload that lands in between changes what it tests.

Repeated ids count once, and a deployment takes at most 20 builds. Every id must be a build of your workspace that has not been deleted, or QA Wolf refuses the report.

A report that omits it keeps the builds stored by earlier reports of the same deployment. A mobile deployment has no URL, so it reports `builds` and `service` without `deployment-url`, as long as `environment` names an existing environment. See [deploying a build](#deploying-a-build).

### `deployment-id`

Your own identifier for the deployment, for example a hosting provider's deployment id. Reports that share an id update one deployment, and only the first `success` report evaluates triggers, so never pass a constant.

When omitted, the action derives the id from the workflow run id, the run attempt, the job and the environment. That makes every job, every re-run and every environment a distinct deployment, so a re-run of a failed job starts runs again. An environment name too long to fit the id's 255 characters is carried as a short digest of itself.

Set it when one job definition deploys the same environment more than once at a time, such as a `strategy.matrix` leg. The derived id is composed from the workflow run, the run attempt and the job name, and every leg of a matrix shares all three, so without an id of your own the legs report into one deployment, only the first `success` evaluates triggers, and the rest start nothing while the workflow stays green. See [deploying from a matrix](#deploying-from-a-matrix).

### `changes`

Which changes to send with the report: the commits and pull requests the deployment ships. QA Wolf uses them to pick the flows that test what changed, including commits pushed straight to a branch, deployments of a specific commit, and repositories QA Wolf's code host integration doesn't read.

- `none`, the default: the deployment is reported without changes, exactly as before.
- `since-last-deploy`: the commits since the one QA Wolf last saw deployed to the environment.
- `pull-request`: the pull request this deployment builds, as one change. Use it on pull request builds, especially ones deployed into their own environment.

See [sending the deployment's changes](#sending-the-deployments-changes).

### `send-changes`

Deprecated. Replace `send-changes: true` with `changes: since-last-deploy`, which sends the same changes. On pull request builds, use `changes: pull-request`. `send-changes: true` still works and logs a warning, but is rejected together with `changes`; `send-changes: false` is ignored.

### `qawolf-base-url`

The base URL of the QA Wolf API. Defaults to `https://app.qawolf.com`.

## Auto-Extracted Inputs (Optional)

The following inputs are extracted from the GitHub event context. Set them only to override what the event carries.

### `sha`

The SHA of the deployed commit.

### `branch`

The deployed git branch.

### `commit-url`

A link to the deployed commit, shown in the UI when QA Wolf cannot resolve the commit through your code host integration.

### `pull-request-number`

The pull request number associated with the deployment, if any. Set `GITHUB_TOKEN` in the step's `env` so the action can find the open pull request for the commit on `push` and `deployment_status` events.

## Outputs

### `deployment-id`

The id of the deployment QA Wolf recorded.

### `deployment-url`

The QA Wolf page for the environment's runs, where the runs this deployment starts appear.

There is no `run-id` output. QA Wolf evaluates triggers after the report returns, so no run exists yet when the step ends. `deployment-url` is the environment's runs page, not a page for this deployment — the runs this deployment starts appear there alongside the environment's other runs.

## Usage

> ⚠️ The values in the `with` clause depend on your setup. Contact your QA Wolf representative for guidance.

### Trigger action on `push` events

Report a deployment of a main branch, or any other branch, once the deployment is live. Runs start when a trigger matches the deployment.

[GitHub Docs: `push` events](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#push)

```yml
name: Deploy and Notify QA Wolf
on:
  push:
    branches:
      - main
jobs:
  # The deployment URL should be captured in this step, unless the
  # URL is statically defined for the target environment.
  deploy-environment:
    name: Your custom job to deploy
    uses: ./your-custom-action
  # !!IMPORTANT!!: If you don't wait for the deployment to be ready,
  # we might test an outdated version of your app.
  wait-for-deployment:
    needs: deploy-environment
    name: Your custom job to wait for the deployed environment to be ready
    uses: ./your-custom-action
  notify:
    # The deployment URL is read from `deploy-environment`, and the `needs`
    # context only carries the jobs listed here. The called workflow has to
    # declare `deployment-url` in its own `outputs`.
    needs: [deploy-environment, wait-for-deployment]
    name: Report the deployment to QA Wolf
    runs-on: ubuntu-latest
    steps:
      - name: Notify QA Wolf of deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          # The name or alias of the deployed QA Wolf environment
          environment: staging
          # This URL should be captured in the deployment step.
          deployment-url: ${{ needs.deploy-environment.outputs.deployment-url || 'https://static-url.com' }}
```

### Trigger action on `pull_request` events

Preview deployments are commonly used on pull requests to test changes before they are merged. Report the preview deployment into an ephemeral environment named after the pull request; QA Wolf creates it on the first report and copies it from `base-environment`.

[GitHub Docs: `pull_request` events](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#pull_request)

```yml
name: Deploy and Notify QA Wolf
on: pull_request
jobs:
  # The preview deployment URL should be captured in this step
  deploy-preview-environment:
    name: Your custom job to deploy a preview environment
    uses: ./your-custom-action
  # !!IMPORTANT!!: If you don't wait for the deployment to be ready,
  # we might test an outdated version of your app.
  wait-for-deployment:
    needs: deploy-preview-environment
    name: Your custom job to wait for the deployed environment to be ready
    uses: ./your-custom-action
  notify:
    # The deployment URL is read from `deploy-preview-environment`, and the
    # `needs` context only carries the jobs listed here. The called workflow
    # has to declare `deployment-url` in its own `outputs`.
    needs: [deploy-preview-environment, wait-for-deployment]
    name: Report the preview deployment to QA Wolf
    runs-on: ubuntu-latest
    steps:
      - name: Notify QA Wolf of preview deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: pr-${{ github.event.pull_request.number }}
          ephemeral-environment: true
          base-environment: staging
          deployment-url: ${{ needs.deploy-preview-environment.outputs.deployment-url }}
```

### Trigger action on `pull_request` events without naming an environment

Leave `environment` out and the action names the pull request's environment for you, so you never have to build one from the pull request number. This is the recommended shape for pull request testing.

```yml
name: Deploy and Notify QA Wolf
on: pull_request
jobs:
  # The preview deployment URL should be captured in this step
  deploy-preview-environment:
    name: Your custom job to deploy a preview environment
    uses: ./your-custom-action
  # !!IMPORTANT!!: If you don't wait for the deployment to be ready,
  # we might test an outdated version of your app.
  wait-for-deployment:
    needs: deploy-preview-environment
    name: Your custom job to wait for the deployed environment to be ready
    uses: ./your-custom-action
  notify:
    # The deployment URL is read from `deploy-preview-environment`, and the
    # `needs` context only carries the jobs listed here. The called workflow
    # has to declare `deployment-url` in its own `outputs`.
    needs: [deploy-preview-environment, wait-for-deployment]
    name: Report the preview deployment to QA Wolf
    runs-on: ubuntu-latest
    steps:
      - name: Notify QA Wolf of preview deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          base-environment: staging
          deployment-url: ${{ needs.deploy-preview-environment.outputs.deployment-url }}
```

### Trigger action on `deployment_status` events

This workflow is ideal for setups using third-party deployment services that automatically create GitHub deployment statuses. Instead of managing the deployment process yourself, you respond to the status updates from your hosting provider.

[GitHub Docs: `deployment_status` events](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#deployment_status)

```yaml
name: Notify QA Wolf of Deployment
on: deployment_status
jobs:
  notify:
    name: Report the deployment to QA Wolf
    runs-on: ubuntu-latest
    steps:
      - name: Notify QA Wolf of deployment
        # Only report a deployment that succeeded
        if: ${{ github.event.deployment_status.state == 'success' }}
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: ${{ github.event.deployment.environment }}
          # Note that target_url is "The optional link added to the status.".
          # If your vendor is not setting the target_url, this action will not work.
          # You can either contact your vendor or try to compose the URL by following your vendor documentation.
          deployment-url: ${{ github.event.deployment_status.target_url }}
          # The provider already identifies the deployment; reuse its id
          deployment-id: ${{ github.event.deployment.id }}
```

### Deploying from a matrix

Every leg of a `strategy.matrix` shares the job name. When the legs deploy different environments they are already distinct; when they deploy the same one, compose a `deployment-id` that ends in the matrix value:

```yml
jobs:
  notify:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        region: [us, eu]
    steps:
      - uses: qawolf/notify-qawolf-on-deploy-action@v3
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: staging
          deployment-id: "${{ github.run_id }}-${{ github.run_attempt }}-${{ github.job }}:${{ matrix.region }}"
```

**Keep all four parts.** `github.run_attempt` is the one that looks redundant and is not: re-running the workflow keeps `github.run_id` and increments `github.run_attempt`, so an id without it makes the re-run report into the deployment the original already reported. Only a deployment's first `success` report evaluates triggers, so that re-run would start no runs at all, and the step would still pass. `github.job` keeps two jobs that deploy the same environment apart, and the matrix value is what separates the legs.

**Keep the colon before the matrix value.** A job id may contain a hyphen and so may a matrix value, so joining those last two parts with one would let job `deploy-web` with region `us` compose the same id as job `deploy` with region `web-us`: two deployments collapsing into one, where the second `success` report evaluates no triggers and the step still passes — the very failure this id exists to prevent. A colon cannot appear in a job id at all, so the first colon always marks where the job ends and the matrix value begins, whatever that value contains. The earlier parts stay hyphenated because the run id and the attempt are digits, which matches the id the action derives for itself.

A mobile pipeline is the same shape, with the platform as the service as well as the last part of the id, so one trigger can match `android` and another `ios`:

```yml
jobs:
  notify:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        platform: [android, ios]
    steps:
      - uses: qawolf/notify-qawolf-on-deploy-action@v3
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: mobile-staging
          service: ${{ matrix.platform }}
          deployment-id: "${{ github.run_id }}-${{ github.run_attempt }}-${{ github.job }}:${{ matrix.platform }}"
```

### Deploying a build

Upload the build to the environment, then report it with the deployment, so the runs it starts install exactly this build. Uploading to the environment also makes the build its latest, which the QA Wolf editor, AI and later runs use, and, on a static environment, keeps its file from expiring while it is the latest.

Omit `environment` from the upload step only for a build that must not become the environment's latest. Then only the runs of this deployment install it, the editor and AI keep using the previous build, and its file expires with the storage's retention, so re-running the deployment after that skips the build.

```yml
name: Build and Notify QA Wolf
on: push
jobs:
  deploy-android:
    runs-on: ubuntu-latest
    steps:
      # ... build the app
      - name: Upload the build to QA Wolf
        id: upload-build
        uses: qawolf/upload-build-action@v1
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          input-file-path: "app/build/outputs/apk/release/app-release.apk"
          environment: mobile-staging
      - name: Notify QA Wolf of deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: mobile-staging
          service: android
          builds: ${{ steps.upload-build.outputs.build-id }}
```

To ship an Android and an iOS build in one deployment, list both ids, one per line or separated by commas:

```yml
builds: |
  ${{ steps.android.outputs.build-id }}
  ${{ steps.ios.outputs.build-id }}
```

### Sending the deployment's changes

With `changes: since-last-deploy`, the action collects the commits since the commit QA Wolf last saw deployed to the environment from this repository, and sends them with the report. It needs `GITHUB_TOKEN` in the step's `env`, with permission to read the repository's contents and pull requests:

```yml
jobs:
  notify:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: read
    steps:
      - name: Notify QA Wolf of deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          environment: staging
          deployment-url: "https://staging.example.com"
          changes: since-last-deploy
```

- **No checkout needed.** The action compares the two commits through your GitHub server's API with the workflow's own token. It doesn't need a clone of the repository or a deeper `fetch-depth`, and it never reads or runs anything from a checkout. A force push or a new branch is compared from where the two commits meet.
- **When it can't compare**, such as on the environment's first deployment or without `GITHUB_TOKEN`, it sends the commits the `push` event lists instead, when that push is the deployed commit, leaving out ones the repository already had, such as a merged pull request's own commits, unless the push brings no new commit, as when a branch is fast-forwarded to another's. The event doesn't say which commits are on the branch's first-parent line, so a pushed merge of another branch can bring its new commits along as changes of their own. On other events it sends no changes.
- **What's sent.** For each commit or merged pull request: its title, its message or description, and the file paths it changed. Never code or diffs. Secrets QA Wolf recognizes, such as tokens, are removed before anything leaves the job, and a file path holding one is left out. At most the 250 newest changes are sent, from up to the newest 300 commits. The changed paths of the 50 newest commits are read through the API when the push event doesn't list them, one request each, with a renamed file's old and new paths. When QA Wolf doesn't read the repository's pull requests itself, the pull requests behind the 50 newest commits are looked up with the same token, so they are sent with their titles and descriptions.
- **Where the token goes.** Only to the API of the GitHub server the workflow runs on (`GITHUB_API_URL`), over https. It's never sent to QA Wolf and never printed.
- **It never fails the step.** When collecting the changes goes wrong, or takes more than 3 minutes, the log says why, and the deployment is still reported without them. If QA Wolf refuses the changes, the deployment is reported again without them.
- **`pull_request_target` workflows.** These run with your repository's secrets and a token that can write, for pull requests from anyone, including forks. The action reads only the commits' text through the API, and never runs code from the pull request. Don't add a step that runs code from the pull request's checkout before it, and keep in mind that the commit messages and pull request descriptions sent are written by whoever opened the pull request.

#### The pull request a deployment builds

When each pull request is built and deployed into its own environment, there's no earlier deployment of that environment to compare with, so `since-last-deploy` sends nothing on the first deployment. With `changes: pull-request`, the action sends the pull request itself as one change instead: its title, description and changed files, from its base to its head, on every deployment:

```yml
on:
  pull_request:
    branches: ["release/**"]
jobs:
  notify:
    # Pull requests from forks get no secrets, so they can't report here.
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: read
    steps:
      # ... build and deploy the app in a step with `id: deploy`
      - name: Notify QA Wolf of deployment
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
        with:
          qawolf-api-key: "${{ secrets.QAWOLF_API_KEY }}"
          workspace-id: "your-workspace-id"
          base-environment: staging
          deployment-url: "${{ steps.deploy.outputs.url }}"
          changes: pull-request
```

- **The environment.** Leaving `environment` out reports into the pull request's own ephemeral environment, named after the repository and the pull request number, so pull requests with the same number in two repositories never share one. See [without naming an environment](#trigger-action-on-pull_request-events-without-naming-an-environment).
- **Pull requests from forks.** A `pull_request` run from a fork gets no secrets, so the example skips them. To report fork previews, report from a separate trusted workflow, such as one on `workflow_run`, as below.
- **Which pull request.** The one the event carries, or `pull-request-number`. When the job runs on another event, such as `workflow_run`, name it with the inputs that already exist; the pull request's text and files are read by its number:

  ```yml
  pull-request-number: ${{ github.event.workflow_run.pull_requests[0].number }}
  sha: ${{ github.event.workflow_run.head_sha }}
  branch: ${{ github.event.workflow_run.head_branch }}
  ```

  `workflow_run.pull_requests` is empty for pull requests from forks, so those need the number passed another way.

- **No pull request.** When the deployment names none, or on a `merge_group` event, whose commit holds several pull requests, the deployment is reported without changes and the log says why.
- **Only the pull request.** Commits since the environment's last deployment aren't added, so another pull request merged into the base branch isn't read as this one's change. Each deployment sends the whole pull request again, as it stands then.
- **Limits.** At most 1000 changed file paths are sent, in up to 11 requests to the API. Never code or diffs, and secrets QA Wolf recognizes are removed from the text first.
- **When QA Wolf reads the repository's pull requests itself**, through its code host integration, the pull request isn't read or sent: QA Wolf reads it on its side.

### Reading the outputs from a subsequent step (optional)

```yml
jobs:
  notify:
    runs-on: ubuntu-latest
    steps:
      - name: Notify QA Wolf of deployment
        # Add an id for the step
        id: notify-qa-wolf
        uses: qawolf/notify-qawolf-on-deploy-action@v3
        # ...
      - name: Link to the runs
        run: echo "Runs appear at ${{ steps.notify-qa-wolf.outputs.deployment-url }}"
```

## Upgrading from `send-changes`

Replace `send-changes: true` with `changes: since-last-deploy`. On pull request builds, use `changes: pull-request`.

## Upgrading from v2

`v2` reports through the legacy deploy webhook, which only legacy triggers see. `v3` reports through the public API, which only triggers see. A deployment is evaluated once, when it is first reported as successful, so a workspace that upgrades before it has triggers gets no runs. Follow this order:

1. **Create triggers** in your QA Wolf workspace, equivalent to the legacy triggers your deployments match today, and leave them unpaused. Do this first: the step passes whether or not a trigger matches, so upgrading without them looks like success and starts nothing.
2. **Rename `deployment-type` to `environment`, and check the value.** `v3` rejects `deployment-type`. The value it carried named a legacy deployment type, so it is not automatically an environment name: every value your workflow sends must now be the name or alias of an environment in the workspace, because `v3` creates an environment for a name it does not recognise.
3. **Edit the workflow:** point `uses:` at `qawolf/notify-qawolf-on-deploy-action@v3`, add `workspace-id`, and delete `deduplication-key` if present.
4. **If you used legacy pull request testing, send nothing for `environment`.** Legacy derived a per-pull-request environment from the pull request alone, and so does `v3` when `environment` is absent, under the same name. Leaving it out is the recommended migration: your existing pull request environments are reused. Naming one explicitly, such as `pr-${{ github.event.pull_request.number }}`, also works but creates a second set of environments alongside the ones legacy left behind.
5. **Remove any consumer of the `run-id` output.** `v3` has none: runs start after the report returns. If your workflow polls the CI greenlight status with that id, stay on `v2` until a replacement wait step ships.
6. **Pause the legacy triggers.** Until you switch to `v3` they keep working, and once you have switched they no longer see your deployments.

What stays the same: `qawolf-api-key`, `deployment-url`, `variables`, `sha`, `branch`, `commit-url`, `pull-request-number`, `qawolf-base-url` and `GITHUB_TOKEN`.
