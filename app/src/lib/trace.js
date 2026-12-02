// Prompts, model output and the echoed user message stay on the server. Only the test environment may expose them in the trace
// (so integration tests can check what the model was given). Production never sends them to the browser.
export const exposePrompts = (env) => env?.APP_ENV === "test";
export const hidePrompts = (tr) => { const { system, user, raw, prompt, prompt_chars, prompt_clipped, ...rest } = tr || {}; return rest; };
export const traceFor = (env, tr) => (exposePrompts(env) ? tr : hidePrompts(tr));
