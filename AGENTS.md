@AGENTS.md

# React Component Generator - Operational Rules

## Operational Commands

All commands use `bun` exclusively. npm/yarn/pnpm are not supported.

```bash
# Install dependencies
bun install

# Development: API server + Vite simultaneously
bun run dev

# Start API server only (port 3002)
bun run server

# Build: TypeScript check + Vite bundle
bun run build

# Run all tests (vitest, includes src/ and server/)
bun test

# Watch mode tests
bun test:watch

# Lint code
bun lint
```

Server runs on `http://localhost:3002`, Vite frontend on `http://localhost:5173`. Proxy at `/api` routes to `http://localhost:3002`.

## Golden Rules

### 1. API Key Resolution Order (Security Boundary)
**Rule:** Client-provided API keys override environment keys. Always validate at both client and server.

**Evidence:** 
- server/index.ts:64-65 `resolveApiKey(provider, clientKey)` returns `clientKey || ENV_KEYS[provider] || null`
- src/App.tsx:34-36 client-side gate: `!apiKey.trim() && !hasEnvKey` blocks generation if both missing

**Why:** Dual validation prevents accidental exposure. If either gate fails, requests still arrive at server; server gate must catch it. Removing either check breaks the defense.

**How to apply:** When modifying API key handling, ensure both `resolveApiKey()` and client UI validation exist. Never rely on one alone.

---

### 2. Google Model Fallback is Non-Optional (Hard Constraint)
**Rule:** All Google API calls must use `withModelFallback()`. Anthropic calls must NOT use fallback.

**Evidence:**
- server/index.ts:5 `GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash']`
- server/index.ts:134-136 `callGoogle()` delegates to `withModelFallback(GOOGLE_MODELS, ...)`
- server/index.ts:68-96 `callAnthropic()` calls API directly, no loop

**Why:** Google has unreliable quota; we fallback to lighter model. Anthropic doesn't need fallback. This asymmetry is intentional and reflects API reliability differences.

**How to apply:** New Google model? Update GOOGLE_MODELS array. Adding Google feature? Use `withModelFallback()`. Never inline retry logic—use the utility.

---

### 3. Code Normalization is Pure, Server Fetch is Not (Test Boundary)
**Rule:** `stripCodeFences()` and `ensureRenderCall()` are pure functions with unit tests. `Bun.serve()` fetch handler has no unit tests.

**Evidence:**
- server/generator.ts: Pure functions with no I/O (tested in generator.test.ts)
- server/index.ts: `Bun.serve()` with side effects (no tests)
- server/fallback.ts: Pure utility (no tests)

**Why:** Pure logic is testable; server I/O is environment-dependent. Splitting keeps tests fast and focused.

**How to apply:** Extract normalization logic from server handlers into pure functions in generator.ts. Keep Bun.serve fetch logic minimal. Test new code paths only if they're pure.

---

### 4. LivePreview Requires Explicit `render()` Call (Hard Constraint)
**Rule:** Generated code must call `render(<ComponentName />)` at the end. `ensureRenderCall()` auto-injects if missing.

**Evidence:**
- src/components/LivePreview.tsx:14 `<LiveProvider code={code} noInline>`
- server/generator.ts:12-24 `ensureRenderCall()` searches for component definition and injects `render(...)` if absent

**Why:** react-live with `noInline={true}` will not render anything without an explicit `render()` call. User might forget it; generator auto-adds it.

**How to apply:** When modifying SYSTEM_PROMPT, ensure it encourages `render()` calls but doesn't mandate them (ensureRenderCall handles it). Never remove the call from code responses; let the utility handle injection.

---

### 5. API Key Never Logged or Exposed in Error Messages (Security Boundary)
**Rule:** Error responses must never include the resolved API key. Mask provider and HTTP status only.

**Evidence:**
- server/index.ts:171-173 error response says `"API key is required. Set ANTHROPIC_API_KEY..."`, never echoes the key
- server/index.ts:192-211 error handler catches and maps errors to generic messages (503, 429, 500) without API key

**Why:** If error response leaks to logs, frontend, or external monitoring, the key is exposed. Users might forward errors to public forums.

**How to apply:** Reject requests with missing keys early (line 169-174). When catching provider errors, extract only status codes and generic messages; never include the key, headers, or request body in error text.

---

## Project Context

Generate React components from natural-language prompts using AI. Two providers: Anthropic Claude (primary) or Google Gemini (fallback). Real-time preview with react-live; copy-paste code for component reuse.

**Tech Stack:** React 19, TypeScript, Vite (frontend) | Bun (API proxy server) | Vitest + jsdom (tests)

---

## Standards & References

- **Commit Style:** Conventional Commits (`feat:`, `fix:`, `refactor:`, etc.) in Korean. Include evidence file paths for non-obvious changes.
- **Naming:** camelCase (functions, variables), PascalCase (React components), SCREAMING_SNAKE_CASE (constants).
- **TypeScript:** Strict mode in tsconfig.json. Use explicit types in function signatures; infer locally.
- **Tests:** Place `*.test.{ts,tsx}` next to source. Use vitest + React Testing Library for components.
- **Env Keys:** .env stores ANTHROPIC_API_KEY and GOOGLE_API_KEY; never commit .env. Create .env.example template.

**Self-Healing Rule:** If code drifts from these rules, propose updates via PR description. Rules serve the codebase, not vice versa.

---

## Context Map

- **[Server: API Proxy & Model Fallback](./server/AGENTS.md)** — Modifying fetch handlers, provider calls, error maps.
- **[Frontend: React Components & react-live](./src/AGENTS.md)** — UI layout, component rendering, API integration.
