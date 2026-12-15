# Repository Guidelines

## UI revamp and shared memory (read first)

The Student and Instructor UIs were rebuilt in phases (`docs/UI_REVAMP_PLAN.md`) and cut over on 2026-11-17 (D-021): they are the only Student and Instructor UIs. Revamp v2 (`docs/UI_REVAMP_V2_PLAN.md`, D-037) removes decoration everywhere (no gradients, eyebrows, pulse animations, status dots, or side lines on cards; `npm run style:check`) and rebuilds Admin on the same shared system. Admin was rebuilt in `src/features/admin` (D-038) and reads real data through the LMS API (D-105).

- **Before UI work**, read `docs/ui-memory/CONVENTIONS.md`, skim `docs/ui-memory/DECISIONS.md` and `LEARNINGS.md`, and check `docs/ui-memory/generated/components.md` for something to reuse. The checklist is `.agents/skills/ui-memory/SKILL.md`.
- **In the same PR**, record what you learned (`LEARNINGS.md`) and any choice others must follow (`DECISIONS.md`), update `FLOW_PARITY.md`, and run `npm run memory:sync`. CI fails when generated memory is stale.
- Every spec in `e2e/` must keep passing. They encode the journeys in the role flow documents; change one only with a DECISIONS entry explaining why the journey changed.
- Browse the design system at `/ui-kit`. Run `docs/ui-memory/SCREEN_READER_CHECKLIST.md` with a person after big UI changes.

## Project Structure & Module Organization

This is a React 19 + Vite frontend in TypeScript (adopted file by file; legacy files are `.jsx`). Two ASP.NET Core services sit beside it: `../isms-api` (read-only ISMS API guarded by API-client keys and permissions) and `../server` (the LMS API, which reads ISMS only through that API and stores LMS data in MySQL). All three workspaces read and write through the LMS API (D-032; Admin since D-105). Nothing is kept in the browser.

- `src/main.tsx` mounts `src/app/providers` (TanStack Query) and `src/app/router` (React Router). The router resolves `/student`, `/instructor`, and `/admin` with `app/router/roleRouter.js`, which keeps every legacy URL form working (D-004).
- New code goes in `src/features/<role>/<feature>` and `src/shared/{ui,layout,components,hooks,lib,api,styles}`. See `docs/ui-memory/CONVENTIONS.md` (C-001).
- Admin: `src/features/admin` (screens on `AppShell` and `shared/ui`; API calls in `features/admin/api`, query hooks in `features/admin/hooks`). The LMS API's admin routes are in `../server/src/Lms.Api/Admin`.
- Styles: `src/shared/styles/tailwind.css` (Tailwind v4 with preflight, the tokens, and page base styles; D-039) and `fonts.css` (self-hosted Poppins). There is no other stylesheet.
- `e2e/`: Playwright flow-parity specs. `public/`: static assets. Project scope and data flow: `docs/PROJECT_BRIEF.md`, `docs/ARCHITECTURE.md`, `docs/CODEBASE_MAP.md`, and the role flow docs.

## Build, Test, and Development Commands

- `npm install` installs dependencies from the lockfile.
- `npm run dev` starts the local Vite development server.
- `npm run build` creates the static production build in `dist/`.
- `npm run preview` serves the built output locally.
- `npm run lint` runs Oxlint with the repository's React rules.
- `npm run typecheck` runs `tsc --noEmit` (strict).
- `npm test` runs `test:unit` (legacy `node:test` files and Vitest) and then `test:e2e` (Playwright: desktop Chromium, iPhone WebKit, Pixel Chromium). Run `npx playwright install chromium webkit` once. Set `E2E_PREVIEW=1` to test the production build.
- `npm run memory:sync` regenerates `docs/ui-memory/generated/`; `npm run memory:check` verifies it.
- `npm run budget` (after `build`) checks gzip sizes against the performance budget. Offline and Slow 3G specs run only with `E2E_PREVIEW=1` (production build with the service worker).

Before opening a PR, run lint, typecheck, test, build, budget, and memory:check.

## Coding Style & Naming Conventions

Use React function components and hooks. New files are TypeScript and follow `docs/ui-memory/CONVENTIONS.md`: feature folders, Tailwind utilities over design tokens (no hex values or pixel font sizes in components), and hooks in their own files. In legacy files, match the surrounding quote and semicolon style. Use two-space indentation, PascalCase for components, and camelCase for functions and variables.

## Dashboard Design and Typography

- Keep one visual system across all roles: Poppins, warm white canvas, soft green surfaces, rounded cards, restrained accent colors, and consistent spacing, type scale, focus rings, and button heights. For rebuilt Student and Instructor screens, the design tokens in `src/shared/styles/tailwind.css` are the source of truth.
- Every role's dashboard has one layout (D-066, C-020): `DashboardHeader` (date line, greeting h1, page controls on the right), a focus row (`FocusTile` with the next thing to do, beside a `SummaryStrip` of totals), then `Panel`s with one `PanelLink` each and `ListRow` lists. Admin (D-038, D-066, D-105): quick actions in the focus tile, four totals that open their directory, the term in the date line and the activity-period filter in the heading, then two columns that each stack at their own height (D-106): the wide one has course activity, the classes with the lowest hand-in rate, recent activity, and system and student activity side by side; the narrow one has integration status and learning analytics. An empty panel is one line, never stretched to match its neighbour. Charts are plain bars with the number on each bar; an empty period says so in words. The no-decoration rules (C-019) win over older references such as `.agents/skills/admin-dashboard-design/SKILL.md`.
- Every role uses `src/shared/layout/AppShell`: the same brand, navigation rows, active state, collapse behavior, top-bar search, and phone drawer (Student uses the bottom bar).
- Type scale by purpose (rebuilt screens, decision D-005): page headings 28px on desktop and 24px on phones, section headings 20px, card titles 16px, body and metadata at least 14px,. Nothing is smaller than 14px and nothing is uppercase (C-019). Inputs use 16px.
- Keep dashboards calm and scannable: one clear page heading, one filled focus tile, a summary strip with one useful supporting line per number, and consistent panel spacing. Remove duplicate headings and decorative status badges that repeat nearby information.
- Keep management screens on one directory pattern: page heading and prominent primary action first; search and clearly labeled filters together in a standalone toolbar; records in a padded, rounded card; pagination directly below the records. Use filters that correspond to real record fields and reset to page one when the search or filters change.
- Admin navigation (D-038): Overview, then plain section labels (`NavItem.group`) for Courses, People and access, Oversight, and System (Academic terms, System configuration). Every destination is one click away; there are no expanding categories. Use tabs when a destination combines related directories.
- Make primary actions and filter controls at least 42px high (44px, `min-h-touch`, on rebuilt screens). On narrow screens, stack actions and filters, keep tables horizontally scrollable, preserve row/action spacing, and verify the navigation drawer and all controls remain usable.
- Do not shrink text to fit dense role screens. Adjust wrapping, spacing, or responsive layout first. Keep the Student and Instructor flows identical (proven by `e2e/`) while the visuals change.
- The Admin dashboard shows only what the LMS API returns (D-105): no sample, mock or filler data. A section that cannot load shows an error with a retry; a figure the LMS cannot know is a dash. The top-bar search opens a directory with the words searched, so matching is done by the API.
- On the Admin dashboard, System activity and Student activity share equal columns on wide screens and stack on narrow ones; Learning analytics sits under Integration status (D-106).

## Admin System Administration boundaries

- Admin reads `/api/admin` on the LMS API and nothing else (D-105, `docs/SYSTEM_ADMINISTRATION.md`). Do not add browser-local records, sample rows, or figures computed from invented data.
- ISMS owns people, subjects, sections, class lists and terms. Admin shows them read-only; do not add create, edit, deactivate or delete controls for them. The only things Admin changes are the LMS's own settings (System configuration), through the API.
- Roles are enforced by the LMS API. Role management describes them; it must not become an editable matrix that enforces nothing.
- Keep audit records metadata-only: actor, role, category, action, target, timestamp, and short summary. Never copy answers, submission text, comments, feedback, or setting values into logs. Do not invent timestamps or actors.
- Keep pagination visible at all result counts, including an empty or single-page result. Keep filters together above the table and make the table horizontally scrollable on narrow screens.
- When a list is not the whole school (the API answers `source: "lms"`), keep the note that says so (`SourceNote`).

## Testing Guidelines

- `e2e/*-flow.spec.ts` encode the Student and Instructor flow charts. Rebuilt screens must pass them unchanged. Select by role and accessible name only; the clock is pinned to the seed's "today" (`e2e/fixtures.ts`); an uncaught page error fails a test.
- Tag phone-only journeys `@mobile` and every-device checks `@all`.
- Write Vitest tests beside new code (`*.test.ts(x)`). Legacy `*.test.js` use `node:test`.
- Make sure every new test can fail: check it once against a broken version.
- Also verify interaction changes in the browser at phone and desktop widths. Do not describe a manual check as an automated test.

## Commits & Pull Requests

Use Conventional Commit subjects with a scope (`feat(student): …`, `fix(instructor): …`, `test: …`, `docs(ui-memory): …`), one logical change per commit. Pull requests follow `.github/pull_request_template.md`: the user-visible change, validation commands and results, screenshots for visual changes, and the Memory section.

## Scope & Configuration

Keep demo data fictional. Where the LMS API reads ISMS through the gateway, `/login` signs in with ISMS accounts through the LMS API (D-103, `../server/README.md`). Elsewhere (Demo mode, the browser tests, a local `v1` setup) there are no real accounts: `/login` takes the demo accounts in its Demo accounts menu (or `alex@example.com`, any password, for all three workspaces; D-080) and opens the workspaces (Admin too, D-105), which sign out after 5 minutes without activity (D-078). They send a demo identity the LMS API accepts only in Development and Demo mode. Browser tests start signed in (`e2e/fixtures.ts`); a spec of the sign-in check uses `test.use({ signedIn: false })`. Never commit real student or employee records, API keys, or connection strings: keys and passwords live in user-secrets or environment variables, and the stand-in ISMS database in `../isms-api/db` and the Demo-mode seed hold invented people only. Run the browser tests with the .NET SDK installed: Playwright starts the LMS API in Demo mode (`playwright.config.ts`).
