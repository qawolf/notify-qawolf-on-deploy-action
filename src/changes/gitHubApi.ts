import { z } from "zod";

/** Where and how this job may call its own GitHub server's API. */
export type GitHubApi = {
  baseUrl: URL;
  /** Ends every request still waiting once collecting the changes has taken too long. */
  deadline: AbortSignal;
  fetch: typeof fetch;
  name: string;
  owner: string;
  token: string;
  userAgent: string;
};

// A single slow answer shouldn't hold up the deployment report.
const requestTimeoutMs = 10_000;

/** The job's own API base, only over https and without credentials in it. */
export function apiBaseOf(apiUrl: string | undefined): URL | undefined {
  if (!apiUrl || !URL.canParse(apiUrl)) return undefined;
  const url = new URL(apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`);
  if (url.protocol !== "https:" || url.username || url.password)
    return undefined;
  return url;
}

export type GitHubAnswer =
  | { body: unknown; type: "answered" }
  | { reason: string; type: "failed" };

/**
 * Reads one path of the repository's API with the job's token. The token is
 * never sent anywhere but the job's own API, and never follows a redirect.
 */
export async function readRepositoryApi(
  api: GitHubApi,
  segments: string[],
  query: Record<string, string> = {},
): Promise<GitHubAnswer> {
  const path = ["repos", api.owner, api.name, ...segments]
    .map(encodeURIComponent)
    .join("/");
  const url = new URL(path, api.baseUrl);
  url.search = new URLSearchParams(query).toString();
  const response = await api
    .fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${api.token}`,
        "User-Agent": api.userAgent,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "manual",
      signal: AbortSignal.any([
        api.deadline,
        AbortSignal.timeout(requestTimeoutMs),
      ]),
    })
    .catch(() => undefined);
  if (!response)
    return { reason: "the request to GitHub failed", type: "failed" };
  if (!response.ok)
    return { reason: `GitHub answered ${response.status}`, type: "failed" };
  const body: unknown = await response.json().catch(() => undefined);
  if (body === undefined)
    return { reason: "GitHub answered with no JSON body", type: "failed" };
  return { body, type: "answered" };
}

// Read leniently: a field GitHub adds or drops mustn't fail the report.
export const gitHubCommitSchema = z.object({
  commit: z.object({ message: z.string() }),
  files: z
    .array(
      z.object({
        filename: z.string(),
        previous_filename: z.string().nullish(),
      }),
    )
    .optional(),
  parents: z.array(z.object({ sha: z.string() })).optional(),
  sha: z.string(),
});

export type GitHubCommit = z.infer<typeof gitHubCommitSchema>;
