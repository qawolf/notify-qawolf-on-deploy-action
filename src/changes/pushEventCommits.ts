import { z } from "zod";

import type { DeployCommit } from "@qawolf/ci-sdk";

// Read leniently: a field GitHub adds or drops mustn't fail the report.
const pushedCommitSchema = z.object({
  added: z.array(z.string()).optional(),
  distinct: z.boolean().optional(),
  id: z.string(),
  message: z.string(),
  modified: z.array(z.string()).optional(),
  removed: z.array(z.string()).optional(),
});

const pushEventSchema = z.object({
  after: z.string(),
  commits: z.array(z.unknown()),
});

type PushedCommit = z.infer<typeof pushedCommitSchema>;

function commitOf({
  added,
  id,
  message,
  modified,
  removed,
}: PushedCommit): DeployCommit {
  const listsPaths = [added, modified, removed].some(Array.isArray);
  const paths = [
    ...new Set([...(added ?? []), ...(modified ?? []), ...(removed ?? [])]),
  ];
  return { message, sha: id, ...(listsPaths && { paths }) };
}

/**
 * The commits a push event lists, newest first, with the paths each one
 * added, modified or removed when the event lists them. Commits the
 * repository already had, such as a merged pull request's own commits, are
 * left out so a merge stands for them, unless the push brings no new commit,
 * as when a branch is fast-forwarded to another's. The event names no parents, so this
 * isn't strictly the first-parent line. Undefined when the event isn't a
 * push of the deployed commit or lists none, as when a branch is deleted.
 */
export function pushEventCommits(
  { eventName, payload }: { eventName: string; payload: unknown },
  deployedSha: string | undefined,
): DeployCommit[] | undefined {
  if (eventName !== "push" || !deployedSha) return undefined;
  const event = pushEventSchema.safeParse(payload);
  if (!event.success) return undefined;
  const deployed = deployedSha.toLowerCase();
  if (!event.data.after.toLowerCase().startsWith(deployed)) return undefined;
  const pushed = event.data.commits.flatMap((item) => {
    const commit = pushedCommitSchema.safeParse(item);
    return commit.success ? [commit.data] : [];
  });
  // A merge's new commit stands for the pull request commits the repository
  // already had; a fast-forward of commits from another branch has none new.
  const distinct = pushed.filter((commit) => commit.distinct !== false);
  const commits = (distinct.length > 0 ? distinct : pushed).map(commitOf);
  return commits.length > 0 ? commits.toReversed() : undefined;
}
