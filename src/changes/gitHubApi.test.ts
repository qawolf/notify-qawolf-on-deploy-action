import { jest } from "@jest/globals";

import { apiBaseOf, readRepositoryApi } from "./gitHubApi.js";

function apiOf(fetch: typeof globalThis.fetch) {
  const baseUrl = apiBaseOf("https://github.example.com/api/v3");
  if (!baseUrl) throw Error("Expected an API base");
  return {
    baseUrl,
    deadline: new AbortController().signal,
    fetch,
    name: "storefront",
    owner: "acme",
    token: "ghs_token",
    userAgent: "test",
  };
}

describe("readRepositoryApi", () => {
  it("sends the token only to the job's API host and never follows a redirect", async () => {
    const fetch = jest.fn<typeof globalThis.fetch>(
      async () =>
        new Response(undefined, {
          headers: { Location: "https://elsewhere.example.com/steal" },
          status: 302,
        }),
    );

    await expect(
      readRepositoryApi(apiOf(fetch), ["commits", "abc"]),
    ).resolves.toEqual({ reason: "GitHub answered 302", type: "failed" });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://github.example.com/api/v3/repos/acme/storefront/commits/abc",
    );
    expect(init).toMatchObject({
      headers: { Authorization: "Bearer ghs_token" },
      redirect: "manual",
    });
  });

  it("escapes the path segments so they can't leave the repository's API", async () => {
    const fetch = jest.fn<typeof globalThis.fetch>(
      async () => new Response("{}"),
    );

    await readRepositoryApi(apiOf(fetch), ["commits", "../../../other"]);

    expect(new URL(String(fetch.mock.calls[0]?.[0])).pathname).toBe(
      "/api/v3/repos/acme/storefront/commits/..%2F..%2F..%2Fother",
    );
  });

  it("ends a request once collecting the changes has taken too long", async () => {
    const collecting = new AbortController();
    collecting.abort();
    const fetch = jest.fn<typeof globalThis.fetch>(async (_url, init) => {
      if (init?.signal?.aborted) throw Error("aborted");
      return new Response("{}");
    });

    await expect(
      readRepositoryApi({ ...apiOf(fetch), deadline: collecting.signal }, [
        "commits",
        "abc",
      ]),
    ).resolves.toEqual({
      reason: "the request to GitHub failed",
      type: "failed",
    });
  });

  it.each([
    "http://github.example.com/api/v3",
    "https://user:secret@github.example.com/api/v3",
    "not a url",
    undefined,
  ])("takes no API base from %p", (apiUrl) => {
    expect(apiBaseOf(apiUrl)).toBeUndefined();
  });
});
