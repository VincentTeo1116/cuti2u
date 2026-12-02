// One place for calls that need the signed-in session. Same-origin cookie + the X-Requested-With header the server requires on writes (CSRF).
import { t, N_ } from "/i18n.js";

// Server error code -> English message (the key to translate). Codes whose server text differs per call site are left out on purpose:
// those fall back to the server's own `detail`, which is translated when it is one of KNOWN_DETAILS.
const ERR = {
  auth_required: N_("Please sign in to continue."),
  forbidden_origin: N_("Requests from this origin are not allowed."),
  csrf: N_("Missing request header."),
  auth_unavailable: N_("Sign-in is not configured yet."),
  rate_limited: N_("Too many requests. Please wait a moment."),
  capacity: N_("We've reached today's capacity. Please try again tomorrow."),
  data_unavailable: N_("This is temporarily unavailable. Please try again shortly."),
  internal_error: N_("Something went wrong on our side. Please try again."),
  human_check_required: N_("Please complete the quick human check, then send your message again."),
  human_check_unavailable: N_("The human check is temporarily unavailable. Please try again in a moment."),
  human_check_failed: N_("We could not verify you are human. Please try again."),
  place_not_found: N_("That place is not in our data."),
};
export const KNOWN_DETAILS = [
  N_("This shared link does not exist or has expired."), N_("Trip not found."), N_("Chat not found."),
  N_("Please give the trip a name (1 to 60 characters)."), N_("Please type a message (1 to 1000 characters)."), N_("Message is too long (maximum 1000 characters)."),
  N_("There is no answer to share yet."), N_("Too many messages to share as a link."), N_("One message is too long to share as a link. Use Share text instead."),
  N_("This conversation is too long to share as a link."), N_("This chat is too large to sync."), N_("Nothing to share."),
];
// The English key for an error; callers translate it with t() when they show it (so stored errors follow a language switch).
const GENERIC = N_("Something went wrong ({status}).");
const GENERIC_NO_STATUS = N_("Something went wrong.");
export const errKey = (code, detail, status) => ERR[code] || detail || (status ? GENERIC : GENERIC_NO_STATUS);
export const errText = (code, detail, status) => t(errKey(code, detail, status), { status });

export async function api(method, path, body) {
  const headers = { "x-requested-with": "cuti2u" };
  if (body !== undefined) headers["content-type"] = "application/json";
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
  } catch {
    const e = new Error(t("Network problem. Please check your connection and try again.")); e.status = 0; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }
  if (!res.ok) {
    const e = new Error(errText(data && data.code, data && data.detail, res.status));
    e.status = res.status; e.code = data && data.code; throw e;
  }
  return data;
}
