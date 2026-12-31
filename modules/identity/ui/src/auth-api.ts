// Signing in, using a link and passwords (A1, A2). These set the session cookie, so the host serves them beside the
// module's own routes and there is no contract client for them; a refusal comes back as the same error as anywhere.
import { ORPCError } from "@orpc/client";
import { AUTH_PATH, LinkView, type AcceptLinkInput, type ChangePasswordInput, type ReadLinkInput, type SignInInput } from "@gramstock/identity-contract/auth";

export interface AuthApi {
  readonly signIn: (input: SignInInput) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly readLink: (input: ReadLinkInput) => Promise<LinkView>;
  readonly acceptLink: (input: AcceptLinkInput) => Promise<void>;
  readonly changePassword: (input: ChangePasswordInput) => Promise<void>;
}

/** `baseUrl` is read when a request is made; `send` is the shell's `fetch`, which may act on a session that ended. */
export function createAuthApi(baseUrl: () => string, send: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init)): AuthApi {
  const call = async (path: string, body?: unknown): Promise<unknown> => {
    const response = await send(`${baseUrl()}${AUTH_PATH}${path}`, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ORPCError("REFUSED", { status: response.status, data: typeof answer === "object" && answer !== null && "data" in answer ? answer.data : null });
    }
    return answer;
  };
  const done = async (path: string, body?: unknown): Promise<void> => {
    await call(path, body);
  };
  return {
    signIn: (input) => done("/sign-in", input),
    signOut: () => done("/sign-out"),
    readLink: async (input) => LinkView.parse(await call("/links/read", input)),
    acceptLink: (input) => done("/links/accept", input),
    changePassword: (input) => done("/password", input),
  };
}
