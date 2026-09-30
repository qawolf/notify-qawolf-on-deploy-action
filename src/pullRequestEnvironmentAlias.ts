import slugify from "slugify";

/** QA Wolf truncates a longer environment name to this length. */
const maxEnvironmentAliasLength = 255;

/**
 * The name QA Wolf gives a pull request's environment. Reporting under a
 * different name creates a second environment for the same pull request.
 */
export function pullRequestEnvironmentAlias({
  owner,
  pullRequestNumber,
  repository,
}: {
  owner: string;
  pullRequestNumber: number;
  repository: string;
}): string {
  return slugify(`${owner}-${repository}-pr-${pullRequestNumber}`, {
    lower: true,
  }).slice(0, maxEnvironmentAliasLength);
}
