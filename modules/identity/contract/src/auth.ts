// Signing in and using a link (A1, A2). These set the session cookie, so the host serves them under `/auth`
// (`AUTH_PATH`) rather than identity's own routes; the rules behind them are identity's, and these are their shapes,
// shared by the host and the screens. A refusal is an `IdentityError` in the error's `data`, as everywhere.
import { z } from "zod";
import { InvitePurpose } from "./records.ts";

export const AUTH_PATH = "/auth";

/** A1: the only rule for a password is its length. The longest only keeps a huge one from tying up the host. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 1000;

/** A password as typed, NFC so that two keyboards that compose letters differently give the same one. Never trimmed. */
const typedPassword = z.string().max(PASSWORD_MAX).transform((text) => text.normalize("NFC"));
/** One being chosen: its length is counted in characters, not UTF-16 units. */
export const NewPassword = typedPassword.refine((text) => Array.from(text).length >= PASSWORD_MIN, "too_small");

const Token = z.string().min(1).max(200);

export const SignInInput = z.object({ username: z.string().max(200), password: typedPassword });
export type SignInInput = z.input<typeof SignInInput>;

export const ReadLinkInput = z.object({ token: Token });
export type ReadLinkInput = z.input<typeof ReadLinkInput>;

/** `username` is for `join` only, where it is the person's name from then on. */
export const AcceptLinkInput = z.object({ token: Token, username: z.string().max(200).optional(), password: NewPassword });
export type AcceptLinkInput = z.input<typeof AcceptLinkInput>;

export const ChangePasswordInput = z.object({ current_password: typedPassword, new_password: NewPassword });
export type ChangePasswordInput = z.input<typeof ChangePasswordInput>;

/** What a link is for, told to whoever holds it. */
export const LinkView = z.object({
  purpose: InvitePurpose,
  household_name: z.string(),
  /** Who made it; null for the command on the server. */
  invited_by_name: z.string().nullable(),
  /** The name of the person it is for; null to join as someone new. */
  name: z.string().nullable(),
});
export type LinkView = z.infer<typeof LinkView>;
