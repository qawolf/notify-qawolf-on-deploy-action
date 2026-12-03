import { collectChanges } from "./collectChanges.js";
import {
  deployment,
  json,
  makeDeps,
  makeGitHub,
  pushEvent,
} from "./collectChanges.test-setup.js";

const noEarlierDeploy = {
  message: "none",
  outcome: "no-earlier-deploy",
} as const;

describe("collectChanges from the push event", () => {
  it("falls back to the push event's commits when GitHub can't compare", async () => {
    const deps = makeDeps(
      makeGitHub(() => json({ message: "Not Found" }, 404)),
    );

    await collectChanges(deps, { ...deployment, event: pushEvent });

    expect(deps.collectDeployChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        commits: [
          { message: "Fix b", paths: ["src/b.ts", "src/c.ts"], sha: "newer" },
          { message: "Add a", paths: ["src/a.ts"], sha: "older" },
        ],
        totalCount: 2,
      }),
    );
    expect(deps.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("GitHub answered 404"),
    );
  });

  it("falls back to the push event's commits on the environment's first deploy", async () => {
    const deps = makeDeps();
    deps.findLastDeployedCommit.mockResolvedValue({
      message: "none",
      outcome: "no-earlier-deploy",
    });

    await collectChanges(deps, { ...deployment, event: pushEvent });

    expect(deps.fetch).not.toHaveBeenCalled();
    expect(deps.collectDeployChanges).toHaveBeenCalledWith(
      expect.objectContaining({ totalCount: 2 }),
    );
  });

  it("leaves out the pushed commits the repository already had, such as a merged pull request's own, and reads the paths the event leaves out", async () => {
    const deps = makeDeps();
    deps.findLastDeployedCommit.mockResolvedValue({
      message: "none",
      outcome: "no-earlier-deploy",
    });

    await collectChanges(deps, {
      ...deployment,
      event: {
        eventName: "push",
        payload: {
          after: "head",
          commits: [
            { distinct: false, id: "branch1", message: "Add the cart" },
            {
              distinct: true,
              id: "merge1",
              message: "Merge pull request #7 from acme/cart\n\nAdd a cart",
            },
          ],
        },
      },
    });

    expect(deps.collectDeployChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        commits: [
          {
            message: "Merge pull request #7 from acme/cart\n\nAdd a cart",
            paths: ["src/cart.ts"],
            sha: "merge1",
          },
        ],
        totalCount: 1,
      }),
    );
  });
  it("uses no push event that didn't push the deployed commit", async () => {
    const deps = makeDeps();
    deps.findLastDeployedCommit.mockResolvedValue(noEarlierDeploy);

    await expect(
      collectChanges(deps, { ...deployment, commitSha: "older" }),
    ).resolves.toBeUndefined();
    expect(deps.collectDeployChanges).not.toHaveBeenCalled();
  });

  it("keeps the commits of a fast-forward to commits another branch already had", async () => {
    const deps = makeDeps();
    deps.findLastDeployedCommit.mockResolvedValue(noEarlierDeploy);

    await collectChanges(deps, {
      ...deployment,
      event: {
        eventName: "push",
        payload: {
          after: "head",
          commits: [
            { added: ["a.ts"], distinct: false, id: "older", message: "Add a" },
            { added: ["b.ts"], distinct: false, id: "head", message: "Fix b" },
          ],
        },
      },
    });

    expect(deps.collectDeployChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        commits: [
          { message: "Fix b", paths: ["b.ts"], sha: "head" },
          { message: "Add a", paths: ["a.ts"], sha: "older" },
        ],
        totalCount: 2,
      }),
    );
  });
});
