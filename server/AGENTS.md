@AGENTS.md

# Server: API Proxy & Provider Dispatch

## Module Context

Bun HTTP server acting as proxy for Anthropic Claude and Google Gemini APIs. Handles request validation, provider routing, model fallback (Google only), error mapping, and CORS. Normalizes AI response text before returning to frontend.

## Tech Stack & Constraints

- **Runtime:** Bun (native TypeScript). Do not use Node.js APIs unless Bun provides them (e.g., `fetch`, `Response`).
- **Provider Libraries:** None. Direct `fetch()` calls to Anthropic and Google APIs (no SDKs).
- **Port:** 3002 (hardcoded in index.ts:139).
- **Proxy Routes:** `/api/config` (GET) and `/api/generate` (POST). All other routes return 404.

## Implementation Patterns

### Request Flow
1. **Validation** (index.ts:159-181): Extract `prompt`, `apiKey` (optional), `provider` from JSON body.
2. **Key Resolution** (index.ts:167): Call `resolveApiKey(provider, apiKey)` — returns client key or env key or null.
3. **Provider Dispatch** (index.ts:183-186): Route to `callAnthropic()` or `callGoogle()`.
4. **Code Normalization** (index.ts:188): `stripCodeFences()` then `ensureRenderCall()`.
5. **Response** (index.ts:190): Return `{ code }` or error object with status.

### SYSTEM_PROMPT Strategy
- Stored in index.ts:7-49. Do NOT inline in function calls; reuse the constant.
- Instructs model: inline styles only, no imports, define component, call `render()`, plain JavaScript (no TS).
- If prompt changes, update in one place (the constant) so both providers see the same instructions.

### Error Handling Map
- **400 Bad Request:** Missing prompt or API key. Message tells user how to provide key.
- **429/503:** Rate limit or service overload. Generic message (no key exposure). Retry-After ignored; client retries.
- **500 Internal:** Catch-all for fetch failures, JSON errors, unexpected responses. Message says `err.message` without keys/headers.

### Model Fallback (Google Only)
- `withModelFallback(GOOGLE_MODELS, attempt)` in fallback.ts tries each model in order.
- First success returns immediately. All failures throw the last error.
- Do NOT call Google API directly; always route through `callGoogle()` which wraps the fallback.

## Testing Strategy

**Unit Tests (generator.test.ts)**
- Test `stripCodeFences()` with various fence formats (tsx, jsx, plain, no fences).
- Test `ensureRenderCall()` with const/function components, existing render calls, no component def.
- Pure functions only; mock nothing. Run as part of `bun test`.

**Integration Tests (fallback.test.ts)**
- Test `withModelFallback()` with passing/failing attempts, empty model list, error propagation.
- Verify first success returns early (does not try remaining models).

**Server Handler (index.ts)** — No unit tests.
- Manual testing: curl or browser console to `/api/generate` and `/api/config`.
- Check CORS headers on responses; OPTIONS requests return 204.
- Verify error message format (never exposes API key).

## Local Golden Rules

### 1. callAnthropic Must NOT Use Fallback (Asymmetry Boundary)
**Rule:** `callAnthropic()` makes a single fetch call. Never add loop logic.

**Evidence:**
- server/index.ts:68-96 directly calls fetch, no retry loop
- server/index.ts:134-136 `callGoogle()` uses `withModelFallback()`, `callAnthropic()` doesn't

**Why:** Anthropic is reliable; Google isn't. If both used fallback, code looks symmetric but mask different reliability profiles. Future dev might copy the pattern unsafely.

**How to apply:** Anthropic breaks? Throw immediately. Don't add retry logic. That's for Google.

---

### 2. API Key Lives From Client Input or Env, Never Hardcoded (Security Boundary)
**Rule:** ENV_KEYS record sources only from process.env. Never embed keys in code. Client-provided key overrides env key.

**Evidence:**
- server/index.ts:59-62 `const ENV_KEYS: Record<Provider, string | undefined> = { anthropic: process.env.ANTHROPIC_API_KEY, google: process.env.GOOGLE_API_KEY };`
- server/index.ts:64-66 `resolveApiKey()` checks client first, then env, then null
- server/index.ts:161-165 destructure from request body, never default to fake key

**Why:** Env keys are user-configured at deploy time. Client keys allow per-request override (useful for testing or multi-tenant scenarios). Hardcoding breaks security and prevents override.

**How to apply:** New key-based feature? Pull from env via ENV_KEYS or request body, never default to a string literal.

---

### 3. Response Always Includes CORS Headers (Hard Constraint)
**Rule:** Every response (success, error, 404) must include CORS_HEADERS.

**Evidence:**
- server/index.ts:51-55 `const CORS_HEADERS = { ... }`
- server/index.ts:142 OPTIONS handler returns headers
- server/index.ts:155, 172, 179, 190, 197, 204, 211, 217 every Response.json() includes `{ headers: CORS_HEADERS }`

**Why:** Frontend on :5173 talks to server on :3002. Without CORS headers, browser blocks all responses.

**How to apply:** Every new endpoint? Add CORS_HEADERS to Response. Copy-paste the header object, don't recreate it.

---

### 4. Normalize Code Before Returning (Test Boundary)
**Rule:** All code transformations happen via `stripCodeFences()` and `ensureRenderCall()`. Never inline regex or string manipulation in the fetch handler.

**Evidence:**
- server/index.ts:188 `ensureRenderCall(stripCodeFences(text))` — pure functions, testable
- server/generator.ts contains logic; index.ts calls it
- generator.test.ts unit tests the normalization

**Why:** Pure functions are fast to test. Inlining makes handler logic bloated and untestable.

**How to apply:** New text transformation? Move logic to generator.ts as a pure function, export it, import it, call it. Don't add regex in index.ts.

---

### 5. Max Tokens Differ by Provider (Asymmetry Boundary)
**Rule:** Anthropic uses max_tokens: 4096. Google uses maxOutputTokens: 8192. Do not change values without reason.

**Evidence:**
- server/index.ts:78 Anthropic: `max_tokens: 4096`
- server/index.ts:107 Google: `maxOutputTokens: 8192` and catches `finishReason === 'MAX_TOKENS'` at line 123

**Why:** Anthropic's Haiku model has lower token window; Google Gemini is more generous. If you cap Anthropic at 8192, it fails. If you cap Google too low, users get truncation warnings.

**How to apply:** Changing models? Check their token limits. Update constants accordingly. Don't copy Anthropic's limit to Google.
