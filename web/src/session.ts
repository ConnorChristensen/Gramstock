// The browser's side of signing in (A1). The session is a cookie the scripts can't read; what is here sends a person
// whose session ended to the sign-in page, and keeps one person's screens from staying up for the next.

/** Where to after signing in: an address of this app, or the start page. */
export function safeNext(next: string | undefined): string {
  if (next === undefined || !next.startsWith("/")) {
    return "/";
  }
  // Resolved as the browser would, which drops tabs and reads `\` as `/`.
  const url = new URL(next, "http://app.invalid");
  const path = url.pathname;
  const elsewhere = url.origin !== "http://app.invalid" || path.startsWith("//") || isOpenPage(path);
  return elsewhere ? "/" : `${path}${url.search}${url.hash}`;
}

/** The pages that work without a session. */
export function isOpenPage(pathname: string): boolean {
  return pathname === "/sign-in" || pathname.startsWith("/join/");
}

let leaving = false;

/** `fetch`, for the host's API: an answer of 401 goes to the sign-in page, which comes back here. */
export async function signedFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401 && typeof window !== "undefined" && !leaving && !isOpenPage(window.location.pathname)) {
    leaving = true;
    window.location.replace(`/sign-in?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  return response;
}

/** Whether the session has ended, asked when the live connection is refused. */
export async function signedOut(): Promise<boolean> {
  const response = await signedFetch("/api/identity/me");
  return response.status === 401;
}

/** One object for sending and hearing: a channel does not hear itself, and would hear a second one in the same tab. */
let channel: BroadcastChannel | null = null;
function tabs(): BroadcastChannel | null {
  if (typeof BroadcastChannel !== "undefined") {
    channel ??= new BroadcastChannel("gramstock-session");
  }
  return channel;
}

/** Loads a page afresh after signing in or out, so nothing read for one person is left in memory, here or in other tabs. */
export function changedPerson(to: string): void {
  tabs()?.postMessage("changed");
  window.location.assign(to);
}

/** Reloads this tab when another one signed in or out, and when the browser brings a page back as it was left. */
export function followPerson(): () => void {
  const reload = () => { window.location.reload(); };
  const shown = (event: PageTransitionEvent) => {
    if (event.persisted) {
      reload();
    }
  };
  window.addEventListener("pageshow", shown);
  const heard = tabs();
  heard?.addEventListener("message", reload);
  return () => {
    window.removeEventListener("pageshow", shown);
    heard?.removeEventListener("message", reload);
  };
}
