import { collectChanges } from "./collectChanges.js";
import {
  collected,
  deployment,
  makeDeps,
  pushEvent,
} from "./collectChanges.test-setup.js";

describe("collectChanges", () => {
  it("compares the last deployed commit with the deployed one along the first-parent line", async () => {
    const deps = makeDeps();

    await expect(collectChanges(deps, deployment)).resolves.toEqual(
      collected.changes,
    );
    expect(deps.findLastDeployedCommit).toHaveBeenCalledWith({
      deployingCommitSha: "head",
      environment: { name: "staging" },
      repository: "acme/storefront",
      service: undefined,
      workspaceId: "workspace-1",
    });
    expect(deps.collectDeployChanges).toHaveBeenCalledWith({
      commits: [
        {
          message: "Fix the checkout total",
          paths: ["src/cart.ts"],
          sha: "head",
        },
        {
          message: "Merge pull request #7 from acme/cart\n\nAdd a cart",
          paths: ["src/cart.ts"],
          sha: "merge1",
        },
      ],
      pullRequests: { token: "ghs_token" },
      totalCount: 2,
      workspaceId: "workspace-1",
    });
    const urls = deps.fetch.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toBe(
      "https://api.github.com/repos/acme/storefront/compare/base...head?page=1&per_page=100",
    );
    expect(urls.every((url) => url.startsWith("https://api.github.com/"))).toBe(
      true,
    );
  });

  it("only counts this repository's deploys, so another repository's can't start the range", async () => {
    const deps = makeDeps();
    deps.findLastDeployedCommit.mockResolvedValue({
      message: "none",
      outcome: "no-earlier-deploy",
    });

    await expect(collectChanges(deps, deployment)).resolves.toBeUndefined();
    expect(deps.findLastDeployedCommit).toHaveBeenCalledTimes(1);
    expect(deps.findLastDeployedCommit).toHaveBeenCalledWith(
      expect.objectContaining({ repository: "acme/storefront" }),
    );
  });

  it("sends the token nowhere without an https API URL", async () => {
    const deps = makeDeps();

    await collectChanges(deps, {
      ...deployment,
      apiUrl: "http://api.github.com",
      event: pushEvent,
    });

    expect(deps.fetch).not.toHaveBeenCalled();
    expect(deps.findLastDeployedCommit).not.toHaveBeenCalled();
  });

  it("collects nothing when there's neither a compare nor a push event", async () => {
    const deps = makeDeps();

    await expect(
      collectChanges(deps, { ...deployment, token: undefined }),
    ).resolves.toBeUndefined();
    expect(deps.collectDeployChanges).not.toHaveBeenCalled();
  });

  it("collects nothing when the SDK can't collect the changes", async () => {
    const deps = makeDeps();
    deps.collectDeployChanges.mockResolvedValue({
      ...collected,
      message: "The installed contracts are too old.",
      outcome: "outdated-contracts",
    });

    await expect(collectChanges(deps, deployment)).resolves.toBeUndefined();
    expect(deps.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("too old"),
    );
  });
});
