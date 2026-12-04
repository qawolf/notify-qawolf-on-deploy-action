import { runAction } from "./runAction.js";
import { deployment, input, makeDependencies } from "./runAction.test-setup.js";

const changes = {
  items: [{ kind: "commit" as const, sha: "abc", title: "Fix checkout" }],
};

describe("runAction with changes", () => {
  it("reports the deployment with the changes collected", async () => {
    const deps = makeDependencies();
    deps.collectChanges.mockResolvedValue(changes);

    await expect(
      runAction({ ...input, changes: "since-last-deploy" }, deps),
    ).resolves.toEqual({ deployment, outcome: "reported" });
    expect(deps.reportStatus).toHaveBeenCalledWith({
      ...input.report,
      changes,
      providerDeploymentId: "18273645-2-deploy:staging",
    });
  });

  it.each(["since-last-deploy", "pull-request"] as const)(
    "collects the changes %s asks for",
    async (asked) => {
      const deps = makeDependencies();

      await runAction({ ...input, changes: asked }, deps);

      expect(deps.collectChanges).toHaveBeenCalledWith(asked);
    },
  );

  it("reports the deployment without changes when none were collected", async () => {
    const deps = makeDependencies();

    await runAction({ ...input, changes: "since-last-deploy" }, deps);

    expect(deps.collectChanges).toHaveBeenCalledWith("since-last-deploy");
    expect(deps.reportStatus.mock.calls[0]?.[0]).not.toHaveProperty("changes");
  });

  it("still reports the deployment when collecting the changes throws", async () => {
    const deps = makeDependencies();
    deps.collectChanges.mockRejectedValue(Error("GitHub is down"));

    await expect(
      runAction({ ...input, changes: "since-last-deploy" }, deps),
    ).resolves.toEqual({ deployment, outcome: "reported" });
    expect(deps.reportStatus.mock.calls[0]?.[0]).not.toHaveProperty("changes");
    expect(deps.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("GitHub is down"),
    );
  });

  it("reports again without the changes when QA Wolf refuses them", async () => {
    const deps = makeDependencies();
    deps.collectChanges.mockResolvedValue(changes);
    deps.reportStatus.mockResolvedValueOnce({
      message: "changes.items.0: unknown field",
      outcome: "invalid-request",
    });

    await expect(
      runAction({ ...input, changes: "since-last-deploy" }, deps),
    ).resolves.toEqual({ deployment, outcome: "reported" });
    expect(deps.reportStatus).toHaveBeenCalledTimes(2);
    expect(deps.reportStatus.mock.calls[1]?.[0]).not.toHaveProperty("changes");
  });

  it("doesn't report again when a report without changes is refused", async () => {
    const deps = makeDependencies();
    deps.reportStatus.mockResolvedValueOnce({
      message: "bad",
      outcome: "invalid-request",
    });

    await expect(
      runAction({ ...input, changes: "since-last-deploy" }, deps),
    ).resolves.toMatchObject({ outcome: "failed" });
    expect(deps.reportStatus).toHaveBeenCalledTimes(1);
  });

  it("reports without changes when collecting them takes too long", async () => {
    const deps = makeDependencies();
    deps.collectChanges.mockReturnValue(new Promise(() => undefined));
    deps.changesDeadline.mockResolvedValue();

    await expect(
      runAction({ ...input, changes: "since-last-deploy" }, deps),
    ).resolves.toEqual({ deployment, outcome: "reported" });
    expect(deps.reportStatus.mock.calls[0]?.[0]).not.toHaveProperty("changes");
    expect(deps.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("took too long"),
    );
  });
});
