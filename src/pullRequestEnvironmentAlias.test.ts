import { pullRequestEnvironmentAlias } from "./pullRequestEnvironmentAlias.js";

// The names QA Wolf gives these pull requests. A change here changes which
// environment a deployment reports into.
const knownAliases = [
  {
    alias: "qawolf-platform-pr-42",
    owner: "QAWolf",
    pullRequestNumber: 42,
    repository: "Platform",
  },
  {
    alias: "acme-corp-web-app-pr-7",
    owner: "acme corp",
    pullRequestNumber: 7,
    repository: "web app",
  },
  {
    alias: "acme.io-site.v2-pr-3",
    owner: "acme.io",
    pullRequestNumber: 3,
    repository: "site.v2",
  },
  {
    alias: "acme_inc-web_app-pr-11",
    owner: "acme_inc",
    pullRequestNumber: 11,
    repository: "web_app",
  },
  {
    alias: "acme-repo-pr-5",
    owner: "-acme-",
    pullRequestNumber: 5,
    repository: "-repo-",
  },
  {
    alias: "acme-cafe-pr-9",
    owner: "açme",
    pullRequestNumber: 9,
    repository: "café",
  },
  {
    alias: "qawolf-platform-pr-999999",
    owner: "qawolf",
    pullRequestNumber: 999999,
    repository: "platform",
  },
];

describe("pullRequestEnvironmentAlias", () => {
  it.each(knownAliases)(
    "answers $alias for $owner/$repository#$pullRequestNumber",
    ({ alias, owner, pullRequestNumber, repository }) => {
      expect(
        pullRequestEnvironmentAlias({ owner, pullRequestNumber, repository }),
      ).toEqual(alias);
    },
  );

  it("truncates a long name to 255 characters", () => {
    const alias = pullRequestEnvironmentAlias({
      owner: "a".repeat(140),
      pullRequestNumber: 123456,
      repository: "b".repeat(140),
    });

    expect(alias).toEqual(`${"a".repeat(140)}-${"b".repeat(114)}`);
    expect(alias).toHaveLength(255);
  });
});
