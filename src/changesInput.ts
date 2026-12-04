import * as core from "@actions/core";

import { optionalInput } from "./optionalInput.js";

/** What changes the deployment is reported with, as the `changes` input names it. */
export type ChangesToSend = "none" | "pull-request" | "since-last-deploy";

const values: ChangesToSend[] = ["none", "since-last-deploy", "pull-request"];

const isChangesToSend = (value: string): value is ChangesToSend =>
  values.some((known) => known === value);

/**
 * The `changes` input, or `send-changes: true`, its deprecated name for
 * `since-last-deploy`. `none` when neither is set.
 */
export function changesInput():
  | { changes: ChangesToSend; type: "valid" }
  | { error: string; type: "invalid" } {
  const sendChanges = optionalInput("send-changes") ?? "false";
  if (sendChanges !== "true" && sendChanges !== "false") {
    return {
      error: "'send-changes' input must be true or false",
      type: "invalid",
    };
  }
  const changes = optionalInput("changes");
  if (changes !== undefined && !isChangesToSend(changes)) {
    return {
      error:
        "'changes' input must be one of none, since-last-deploy or pull-request",
      type: "invalid",
    };
  }
  if (sendChanges === "true" && changes !== undefined) {
    return {
      error:
        "'send-changes' is the deprecated name of 'changes: since-last-deploy'; set only 'changes'",
      type: "invalid",
    };
  }
  if (sendChanges === "true") {
    core.warning(
      "'send-changes' is deprecated. Replace 'send-changes: true' with 'changes: since-last-deploy'. On pull request builds, use 'changes: pull-request'.",
    );
    return { changes: "since-last-deploy", type: "valid" };
  }
  return { changes: changes ?? "none", type: "valid" };
}
