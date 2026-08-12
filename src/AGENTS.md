@AGENTS.md

# Frontend: React Components & react-live Integration

## Module Context

Vite-bundled React 19 app (entry: main.tsx → App.tsx). Two-panel layout: composer on left (PromptInput + API key input), results on right (generated components with live preview via react-live). Communicates with `/api/generate` and `/api/config` endpoints.

## Tech Stack & Constraints

- **Framework:** React 19 (no class components, hooks only).
- **Build Tool:** Vite with React plugin.
- **Preview Engine:** react-live (noInline mode requires explicit `render()` call; see root AGENTS.md rule 4).
- **Testing:** Vitest + @testing-library/react. No snapshots; test behavior, not markup.
- **Styling:** Inline CSS via className + imported .css files (App.css, index.css). No CSS-in-JS libraries.
- **HTTP:** Native `fetch()` only; no axios or libraries.

## Implementation Patterns

### Hook: useComponentGenerator
- **File:** src/hooks/useComponentGenerator.ts
- **Returns:** `{ components, isLoading, error, generate, removeComponent, clearAll }`
- **State:** components array (newest first), loading flag, error string.
- **Flow:** `generate()` sends POST to `/api/generate`, receives `{ code }`, creates GeneratedComponent with unique ID and timestamp, prepends to array.
- **Error Handling:** Catches fetch errors and `data.error` from server. Sets error state; caller (App) displays it in error banner.

### Component Structure
- **App.tsx:** Orchestrator. Manages `apiKey`, `provider`, `envKeys`, error display. Calls `useComponentGenerator()`. Routes `provider` select change to clear input field (line 42-44).
- **PromptInput.tsx:** Stateless prompt textarea + example chips. Calls `onGenerate(prompt)` on form submit or Ctrl+Enter. Button disabled if empty or loading.
- **ComponentCard.tsx:** Shows generated component in a card. Tabs: Preview (LivePreview) and Code (CodeView). Refresh button remounts preview (increments `previewKey`). Regenerate calls `onRegenerate(component.prompt)`.
- **LivePreview.tsx:** Wraps react-live `LiveProvider` and `LivePreview`. Renders component code. Shows errors in LiveError.
- **CodeView.tsx:** Syntax-highlighted code display (see implementation for library choice).

### Config Fetch Pattern
- **App.tsx:24-29:** On mount, fetch `/api/config` to detect which env keys are set (`{ envKeys: { anthropic: bool, google: bool } }`).
- **Fallback:** If fetch fails (server down), envKeys stays `{ anthropic: false, google: false }`. UI shows "직접 입력하거나 서버 환경변수를 설정하세요."
- **Purpose:** Informs user if they can skip manual API key input.

### Error Display
- **App.tsx:124-128:** Error banner shows error state (top-level, dismissible by clearing error or generating success).
- **LivePreview.tsx:18:** LiveError from react-live shows runtime errors in generated code.
- **Hook:** useComponentGenerator sets error on fetch failure; caller reads it.

## Testing Strategy

### Unit Tests (*.test.tsx)
- **PromptInput.test.tsx:** Test button enable/disable states, input value, example click behavior, Ctrl+Enter submit.
- **Component tests:** Render with React Testing Library, interact with `userEvent`, assert DOM state and callback calls.
- **No snapshots:** Test `expect(screen.getByRole(...))` behavior, not snapshot string matching.

### Running Tests
```bash
bun test              # All tests once
bun test:watch       # Watch mode for src/**/*.test.tsx and server/**/*.test.ts
```

### Manual Testing
- Start `bun run dev` and open `http://localhost:5173`.
- Validate: empty prompt disables button; API key input hides/shows password; example chips populate textarea; provider switch clears input; component preview renders; code tab shows syntax highlighting.

## Local Golden Rules

### 1. Provider Change Clears API Key Input (UX Consistency)
**Rule:** When user switches provider, clear the `apiKey` state. Env key detection remains independent.

**Evidence:**
- src/App.tsx:41-44 `handleProviderChange()` sets `setApiKey('')` after `setProvider(newProvider)`

**Why:** Each provider has different API key format (sk-ant- vs AIza-). Old key won't work for new provider. If key persists, user might think it transferred.

**How to apply:** Provider dropdown onChange handler must call `setApiKey('')`. Don't let old provider's key leak to new provider.

---

### 2. LivePreview Uses noInline; ensureRenderCall Handles Injection (Hard Constraint)
**Rule:** react-live is always in `noInline` mode (server/AGENTS.md rule 4). Generated code needs explicit `render()` call. Server auto-injects it if missing.

**Evidence:**
- src/components/LivePreview.tsx:14 `<LiveProvider code={code} noInline>`
- server/generator.ts:12-24 `ensureRenderCall()` auto-injects if missing

**Why:** noInline requires explicit render() to show output. Users might forget it. Server catches and fixes.

**How to apply:** Frontend never validates or injects render calls. Trust server normalization. If live preview shows nothing, check backend logs for `ensureRenderCall()` behavior.

---

### 3. ComponentCard Refresh Uses Key Prop to Remount (State Reset Pattern)
**Rule:** Refresh button increments `previewKey` state, forcing LivePreview to remount and reset component state.

**Evidence:**
- src/components/ComponentCard.tsx:17, 33-34 `const [previewKey, setPreviewKey] = useState(0);` and button onClick increments it
- src/components/ComponentCard.tsx:70 `<LivePreview key={previewKey} code={component.code} />`

**Why:** Generated component might be stateful (e.g., animation, toggle). Remount clears state and reruns animations. Changing `code` prop alone doesn't reset React component instance.

**How to apply:** Refresh button or any "reset component" feature must increment a key prop on the child component. Don't use conditional rendering or state reset; key remounting is cleaner.

---

### 4. API Key Placeholder Shows Server Status (Security UX)
**Rule:** Input placeholder changes based on `hasEnvKey`. If env key exists, show "서버 키 사용 중...". If not, show provider-specific placeholder (sk-ant- or AIza-).

**Evidence:**
- src/App.tsx:31 `const hasEnvKey = envKeys[provider];`
- src/App.tsx:103-107 ternary placeholder: `hasEnvKey ? '서버 키 사용 중...' : PROVIDER_CONFIG[provider].placeholder`

**Why:** Users need to know if manual input is optional. Also hides actual key format if env key is set (privacy).

**How to apply:** Check `envKeys[provider]` before rendering input. Update PROVIDER_CONFIG if new provider added.

---

### 5. Error Dismissal is Implicit; No Manual Clear Button (Simple Error Flow)
**Rule:** Error banner shows error state from hook. No explicit "dismiss" button. Error auto-clears on successful generation or manual setError(null).

**Evidence:**
- src/App.tsx:124-128 error banner shown if error, no dismiss button
- src/hooks/useComponentGenerator.ts:20 `setError(null)` on new generate attempt
- Hook clears error on success (line 42)

**Why:** Accidental errors (bad network, wrong key) should fade when user retries. No click fatigue.

**How to apply:** Don't add dismiss button to error banner. Error clears naturally on next action or success. If user needs to see an error again, they'll see it in their next attempt.
