# Japflix Voca (Web)

A vocabulary service for words you pick up from Netflix subtitles: save them, generate example sentences, and quiz yourself on them.
Words saved through the Japflix Chrome extension are managed here, and the web app also works on its own.

- Frontend: this repository (Next.js App Router)
- Backend: a separate Spring server (`NEXT_PUBLIC_API_HOST`)

## Features

| Screen | Route | What it does |
| --- | --- | --- |
| Wordbook | `/` | Words per directory (folder), add/delete, learned toggle, server-side pagination (10 per page) |
| Login / Sign up | `/login`, `/signup` | JWT login, shared password policy with a live checklist |
| Create sentences | `/others/create-sentences` | Pick a word, a target language and a tone (Formal/Casual/Friendly), then save the generated sentences you want |
| Sentence lists | `/others/view-sentences` | Sentences for one word (`?wordId=`) or every sentence you have saved |
| Study words | `/review` | Spaced repetition over one folder at a time. Runs in the browser and works through connection drops; results are sent in batches |
| Subtitle lines | `/others/original-sentences` | Lines saved from subtitles, filtered by language, title, keyword or word (`?wordId=`), with a link back to the scene |
| Quiz | `/others/quiz` | Multiple choice (distractors drawn from the same folder) or free text, configurable question count and time limit; the last 10 results are kept in `localStorage` |
| Shared folders | `/others/shared-folder` | Publish one of your directories, or copy another user's public directory into your own wordbook |
| Settings | `/others/settings` | Edit profile description, change password, log out, delete account |
| Terms / Privacy | `/terms`, `/privacy` | Policy pages for the Chrome extension review (reachable without signing in) |

Also:

- **Onboarding guide** — a six-step walkthrough on the first visit; reopen it any time from the menu → *How to use* (`localStorage`).
- **Meaning language** — every folder records which language its meanings are written in, as an ISO 639-1 code. New folders preselect a guess from the browser locale, and the wordbook and shared-folder screens can filter on it.
- **23 display languages** — the same ones the Japflix extension supports. The first visit follows the browser language; the picker in the footer and in Settings remembers a choice in the `locale` cookie. Arabic is laid out right to left. The Terms and Privacy bodies are English only.
- **Kundoku / Ondoku columns** — shown only when the folder's study language is Japanese.
- **Responsive** — a mobile style sheet is merged in below 768px.

## Tech stack

- Next.js 15 (App Router, Turbopack) · React 19 · TypeScript
- axios, with interceptor-driven token refresh
- Tailwind CSS v4 for globals, inline styles for components
- lucide-react

## Getting started

Node.js 20 or newer is recommended.

```bash
npm install
```

Create `.env.local` in the project root and point it at the backend:

```bash
NEXT_PUBLIC_API_HOST=https://voca-app-backend.foopky.com
```

```bash
npm run dev     # dev server (http://localhost:3000)
npm run build   # production build
npm run start   # serve the build
npm run lint    # ESLint
npm test        # unit tests (needs Node.js 22.18 or newer, which runs TypeScript directly)
```

## Project layout

```
src/
├── middleware.ts                 # checks/refreshes the access token before any page renders
├── app/
│   ├── layout.tsx                # shared layout, footer, mobile viewport
│   ├── page.tsx                  # reads the cookies and hands the token to WordbookClient
│   ├── WordbookClient.tsx        # the wordbook itself
│   ├── api/
│   │   ├── set-token/            # issues the httpOnly cookies after login
│   │   ├── refresh/              # exchanges the refresh token and rotates the cookies
│   │   ├── clear-token/          # logout (revokes upstream) and cookie removal
│   │   └── get-token/            # CORS endpoint for the browser extension
│   ├── component/                # Footer, LanguageSelect, OnboardingGuide, PasswordChecklist
│   ├── review/                   # spaced-repetition study screen and its settings
│   └── others/                   # quiz, shared-folder, settings, create/view/original-sentences
├── lib/
│   ├── api.ts                    # axios instances + 401 retry interceptor
│   ├── auth.ts                   # cookie options, JWT exp decoding, refresh call (runtime agnostic)
│   ├── review-rules.ts           # step, order and due-time rules (pure, unit tested)
│   ├── review-db.ts              # IndexedDB: session, cards and unsent answers, per user
│   ├── review-sync.ts            # sending, loading and folder changes, one at a time across tabs
│   ├── subtitle.ts               # scene links, blanks and highlighting (pure, unit tested)
│   ├── words.ts                  # word paging helpers (page size, sort)
│   ├── i18n.ts                   # display languages, browser-language matching, placeholders
│   ├── i18n-server.ts            # picks the locale and loads its messages (server only)
│   ├── i18n-client.tsx           # I18nProvider and useI18n()
│   ├── sentences.ts              # sentence tones and their labels
│   ├── languages.ts              # meaning-language codes, normalization and filter helpers
│   ├── password.ts               # policy shared by signup and password change
│   └── responsive.ts             # useIsMobile, useResponsiveStyles
├── messages/                     # UI text, one JSON file per display language
└── types/contents.ts             # backend DTO types
```

## Authentication

Tokens live in **httpOnly cookies** (`authToken`, `refreshToken`, `userId`); the client only ever holds the access token **in memory**.

1. **Login** — the `POST /api/auth/login` response is handed to `/api/set-token`, which sets the cookies server-side.
2. **Page navigation** — `middleware.ts` checks the access token's `exp` (with a 30-second skew). If it is stale it refreshes, and rewrites the incoming request cookies so the very same render sees the new token. Server Components can read cookies but not write them, which is why refresh happens only in the middleware.
3. **Expiry mid-request** — the response interceptor in `src/lib/api.ts` refreshes via `/api/refresh` and retries once, but only for a 401 with `TOKEN_EXPIRED` or `INVALID_TOKEN` (returned when the server's signing key changes). Concurrent 401s share a single refresh promise, since the backend rotates the refresh token on every use and parallel refreshes would invalidate each other.
4. **Logout / account deletion** — `/api/clear-token` revokes the refresh token upstream and clears the cookies.

`/login`, `/signup`, `/terms` and `/privacy` are public paths in the middleware.
When the backend is unreachable (5xx or a network error) the request is let through instead of being treated as an expired session, so a transient blip does not log the user out.

## Backend endpoints in use

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout` |
| Users | `POST /api/users`, `GET·PUT·DELETE /api/users/{id}`, `PUT /api/users/{id}/password` |
| Folders | `GET /folder/getfolderUser/{userId}`, `POST /folder/wordfolder?user_id=`, `DELETE /folder/{folderId}`, `GET /folder/getwords/{folderId}?page&size&sort`, `POST /folder/addwordtofolder/{language}/{wordId}/{folderId}` |
| Words | `POST /words`, `PATCH /words/{wordId}/learned`, `DELETE /words` (body: `{ wordId, folderId }`) |
| Sentences | `GET /create_sentences?word&language&style`, `POST /sentence`, `GET /sentence/by-user-and-word?userId&wordId`, `GET /sentence/user/{userId}` |
| Subtitle lines | `GET /original-sentences`, `GET /original-sentences/works`, `DELETE /original-sentences/{id}` |
| Review | `GET /reviews/session?timeZone=`, `POST /reviews/sync`, `GET·PUT /reviews/settings` |
| Shared folders | `GET /sharedFolder`, `POST /sharedFolder`, `GET /sharedFolder/{userId}`, `DELETE /sharedFolder/{userId}/{sharedFolderId}`, `POST /sharedFolder/{userId}/{folderId}/copy` |

List endpoints are expected to return the Spring `PagedModel` envelope (`content`, `page`, `totalPages`, `totalElements`, …), where `page` is 0-based — the UI numbers pages from 1.

## Things to know before changing this

- **Folder lists are deliberately not passed through the URL.** `WordFolder` embeds a `User` (password included), so a query string would leak it into the address bar, browser history and server logs. Each screen fetches its own folders.
- **`PUT /api/users/{id}` is a full replace and stores `password` verbatim.** Sending a plaintext value, or omitting the field, locks the account out. The settings screen currently hands back the hash it read from `GET`; drop that field once the backend stops accepting a password on this route.
- **The password policy lives in one place, `src/lib/password.ts`** (8+ characters, upper/lower/digit/symbol, BCrypt's 72-byte limit). The browser-side checks are a UX affordance — enforcement has to happen server-side.
- **UI text goes through `t("key")` from `useI18n()`.** Add new text to `src/messages/en.json` and to every other language; the build fails if a file lacks a key. Counts are phrased as `Words: {count}` so no language needs plural rules.
- **Use logical style properties** (`marginInlineStart`, `insetInlineEnd`, `textAlign: "start"`) instead of left/right, or the Arabic layout breaks.
- **Styling is inline**, and a media query cannot reach an inline style. Each screen keeps a partial mobile style sheet and merges it with `useResponsiveStyles(base, mobile)`.
- **`fetchAllWords` is for the quiz only** — it needs the whole pool to sample questions and build distractors. Anything that just displays words must page.
- **`learned` is stored per user, through `PATCH /words/{wordId}/learned`.** Don't use `PUT /words` for it: that edits the word itself and returns 403 when another user has saved it too, or when it is not in a folder yet.
- **Study answers are sent in batches, not one by one.** They wait in IndexedDB (`vocab-review-{userId}`) until there is nothing left to show, the user presses send or load, or a word or folder is about to change. Loading always sends first and stops if that fails, because it replaces every stored card.
- **Review times use the server's clock** (`reviewNow`), since the backend keeps whichever answer is newer and devices disagree about the time.
- **An expired session keeps the unsent answers**; only an explicit logout or account deletion removes the database.
- **`POST /sharedFolder/{userId}/{folderId}/copy` creates a new folder on every call**, so the button is disabled while a copy is running. `userId` is the person who shared the folder, not the signed-in user.
- **`GET /create_sentences` can return 400 (rejected input) or 429 (20 calls per user per 60 seconds, shared with meaning auto-fill).** Each has its own message on the create-sentences screen.
- Deleting the last directory recreates `(Default)` automatically, and deleting any directory requires typing its name: the backend also deletes its shared post and any words saved only there.

## Deployment

Deploys as-is to Vercel or any Next.js-capable host; the only required environment variable is `NEXT_PUBLIC_API_HOST`.
Cookies are marked `secure` in production, so HTTPS is required.

---

Developed by CHOI JAEMIN · ckhsa03@gmail.com
