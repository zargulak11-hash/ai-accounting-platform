# FINLEDIQ Mini — Frontend

React 19 · TypeScript (strict) · Vite 7 · Tailwind CSS 4 · React Router 7 · TanStack Query 5 ·
React Hook Form + Zod · Axios · Vitest + Testing Library + MSW

- API contract (source of truth): [../docs/api/mini-module-01-business-account-access.md](../docs/api/mini-module-01-business-account-access.md)
- Module 01 spec: [../docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md](../docs/mini/modules/module-01-business-account-access/MODULE_SPEC.md)

## Setup

Requirements: Node.js ≥ 22.18 (tested with 24.20).

```bash
cd frontend
npm ci
npm run dev          # http://localhost:5173 — /api is proxied to http://127.0.0.1:8000 (the backend)
```

Start the backend first (see [../backend/README.md](../backend/README.md)). Because the dev server proxies `/api`,
the browser talks to a single origin and no backend CORS change is needed for local development.
Optional overrides go in `frontend/.env.local` (see `.env.example`; never put secrets there —
every `VITE_*` value is public).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type check + production build into `dist/` (adds a strict Content-Security-Policy) |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint (typescript-eslint strict, React hooks), zero warnings allowed |
| `npm test` | Unit and component tests (MSW mocks the API; no real network) |
| `npm run i18n:check` | Lists message keys not yet translated into Tajik / Russian |

## Structure

```
src/
  app/          App, providers, router, query client, session watcher
  routes/       paths, guards (auth / forced password change / business / permission), error page
  lib/
    api/        Axios client (auth header, single-flight refresh), typed errors, token store, contract types
    auth/       session hook
    i18n/       tg / ru / en messages (English is the fallback), translator, error-code messages
    validation/ phone and password rules mirroring the backend
  components/
    ui/         design system: Button, Input, PasswordInput, PhoneInput, Select, Card, Dialog, ConfirmDialog,
                Table, Badge, Alert, ErrorAlert, Spinner, Skeleton, EmptyState, Toast
    layout/     AuthLayout, AppShell, PageHeader, LanguageSwitcher, Logo, status states
    forms/      FormField, backend field-error mapping
  features/     auth, account, business, members (screens are filled in by Phases D–F)
  styles/       Tailwind theme tokens — FINLEDIQ Dark Premium Emerald
  test/         test setup, MSW server, contract-shaped fixtures
```

## Security decisions

- **Tokens live in memory only** (access and refresh). Nothing is written to localStorage, sessionStorage
  or cookies, so reloading or closing the tab signs the user out. The `TokenStore` interface
  (`src/lib/api/token-store.ts`) is the single place to change this later (e.g. HttpOnly cookies).
- **Single-flight refresh**: concurrent requests share one `POST /auth/refresh`, because the backend rotates
  refresh tokens and treats a reused old token as theft.
- On session end all cached server data is dropped.
- Role checks in the UI (`my_permissions`) only hide actions; the backend enforces every permission and
  tenant boundary.
- The only value kept in localStorage is the interface language (not sensitive).

## Localization

`src/lib/i18n/messages/en.ts` defines every key. `tg.ts` and `ru.ts` are filled in by the FINLEDIQ team;
missing keys fall back to English. Backend field messages arrive in English and are shown as-is until
translated codes are added.
