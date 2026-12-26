# Signet — a private proof passport for the open web

**Signet** turns your public X, GitHub and Hacker News accounts into portable, tamper-evident credentials — built on **[Primus Labs zkTLS](https://primuslabs.xyz)**. Reveal the claims you choose, keep the rest to yourself, and let anyone verify what remains from a single link.

It ships ready to demo: **no API keys, database or wallet are needed**. Out of the box it runs a fully functional **Demo mode** with real cryptographic signatures from a public demo attestor and real public GitHub / Hacker News data. Add your own Primus app credentials to `.env` and the mint flow switches to **Live Primus zkTLS** attestations verified by the official `@primuslabs/zktls-js-sdk`.

> Demo proofs are clearly labelled **“Demo proof”** and are **not** real Primus zkTLS attestations. They exist so every screen and every check can be demonstrated offline. See [Trust model](#trust-model--caveats).

---

## Quick start

Requirements: **Node.js 20+** (tested on v24) and npm.

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` to the Express API on **http://localhost:8787**.

For a single production-style server (no dev server, no proxy):

```bash
npm run build
npm start
# → http://localhost:8787  (serves the built app + API from one process)
```

Tests and type-check:

```bash
npm test          # 103 tests across 4 files (templates, proofs, demo fetcher, live Primus flow)
npm run build     # tsc --noEmit && vite build
```

---

## Try it in five minutes

1. **Home** → read the pitch, then **Mint a credential**.
2. Pick **GitHub Builder**, enter `torvalds` (or click a suggestion) and choose **Read public profile**. Signet's server fetches the real public GitHub profile and proposes four claims.
   - *If GitHub rate-limits your server IP*, either try **Hacker News Voice** instead (public handle `pg`) or set an optional `GITHUB_TOKEN` in `.env` — see [Configuration](#configuration).
3. Switch off **Followers** and **Public repos**, leaving only **Username** and **Account age** revealed. The tier still stays **Fellow** — it is computed from the full profile before the optional claims are hidden, and the hidden claims are left out of the signed envelope entirely.
4. Press **Seal credential**. A local passport identity is created for you automatically (no wallet, no password, no private key stored). The signed credential ticket lands in **Your passport**.
5. Press **Open passport** → **Verify** on the credential row (or **Details** → **Verify & log check**). Watch the six server-side checks pass. **Open share page** produces a self-contained link (`/p/<token>`) that reveals only what you kept visible.
6. Open **Verify a proof** in the nav. Paste a share link, raw proof JSON or a bare token — or use **Load a valid demo proof** and **Load a tampered one**.
7. Open **Tamper lab**. Switch between *Inflate a claim*, *Redirect recipient* and *Extend expiry* and watch the original verify while the tampered copy is caught side by side. **Leave untouched** is the control group — both pass.
8. Open **Server & Primus setup** to see live status and the four steps to enable real Primus attestations.

Also try: **Load samples** on the passport page (one credential per template), the raw proof JSON under **What's inside**, exporting / importing a passport backup, and the mobile navigation menu.

---

## What is inside

| Page | What it does |
| --- | --- |
| `/` Home | Explains Signet and why selective disclosure matters; links into every flow. Shows *Open your passport* once an identity exists. |
| `/mint` → `/mint/:slug` | Template picker and 3-step mint flow: **Source → Builder / Review & disclose → Sealed**. Demo and Live tabs. |
| `/passport` | Local passport: holder address, credential list, activity feed, inline verification, share, remove, sample loader, export / import / reset. |
| `/credential/:id` | Credential detail: full ticket, verification & logging, share link, revealed vs. kept-private facts, raw proof JSON, remove. |
| `/verify` | General verifier for any proof JSON, `/p/…` link, `/verify?proof=…` link or token. One-click valid and tampered samples. |
| `/p/:token` | Public share page — decodes the token, verifies it on the server and renders the credential and report. |
| `/lab` | **Tamper lab** — picks a credential, applies one tamper move, verifies the original and the edited copy on the server, and explains why each check catches (or misses) it. Also supports hand-editing JSON. |
| `/setup` | Live status from the server (`/api/status`), four steps to enable live Primus mode, copyable snippets, FAQ. |

### Credentials & templates

| Template | Slug | Source (demo) | Claims | Optional | Tiers |
| --- | --- | --- | --- | --- | --- |
| **X Account Ownership** | `x` | Simulated in demo mode | `screen_name` | none | 1 Verified Handle |
| **GitHub Builder** | `github` | Live `api.github.com/users/:handle` | `login` | `followers`, `public_repos`, `account_age_years` | 1 Contributor · 2 Builder · 3 Maintainer · 4 Fellow |
| **Hacker News Voice** | `hackernews` | Live `hacker-news.firebaseio.com/v0/user/:id.json` | `id` | `karma`, `account_age_years` | 1 Newcomer · 2 Regular · 3 Trusted · 4 Veteran |

- The primary claim is always revealed and determines the data source. Optional claims can be switched off one by one; hidden claims are **absent from the envelope and from the share link**, not just visually masked.
- Tiers are always computed from the full profile (`computeLevel`), then locked under the signature. Receiving a tier 4 credential does not tell the verifier whether it came from followers, repositories or account age.
- Account age is derived (GitHub `created_at`, Hacker News `created` seconds) when the source does not return an explicit age.

### Verification engine (shared by client and server)

`src/lib/proofs.ts` is shared code; the browser and the API run the exact same `verifyProof()` logic. For every proof it runs six checks in order:

1. **Envelope structure** — schema, version, types, `https://` sources, signature shape, no mixed demo/live fields.
2. **Attestor signature** — demo: EIP-191 `personal_sign` recovery against the public demo attestor, typed-data-free canonical JSON; live: the official Primus SDK's `verifyAttestation()` applied to the raw attestation (recovering the signer and comparing it with the attestor address for the configured environment).
3. **Template allowlist** — the envelope's template and template id are recognised; live proofs must match the server-configured Primus template id for that source (when the server is configured).
4. **Recipient & data binding** — demo: the canonical source URL for the template + revealed handle, method `GET`, evidence digest; live: the envelope's recipient, source URL, template source pattern, revealed claims, issue time and attestor must all equal what is inside the signed Primus attestation.
5. **Validity window** — not expired, not issued in the future beyond 5 minutes of clock skew, `expiresAt > issuedAt`, lifetime at most 365 days. Credentials default to 30 days.
6. **Claim constraints** — at least one revealed claim, only allowlisted keys, type / length / range rules (counts are whole numbers within `0 .. 1,000,000,000`; ages within `0 .. 80`), the template's level ladder, and live tiers re-derived from the signed claims.

Tampering with a revealed claim, the recipient or the expiry breaks the signature, and for live proofs it also breaks the binding between the envelope and the signed Primus attestation — so a re-signed but mismatched envelope is still rejected.

---

## Demo mode vs. Live Primus mode

### Demo mode (default — zero configuration)

- **GitHub** and **Hacker News** profiles are fetched from their real public APIs by the server (5-minute in-memory cache, 10 s timeout, HTML stripped from bios, numbers clamped). **X** is simulated locally because the real `api.x.com` endpoint needs an authenticated session and Primus; the UI says so.
- The server (or client) builds a signed envelope: recipient = local passport address, claims = revealed subset, level = tier from full profile, source URL, expiry, evidence digest — then signs the canonical JSON with a **public, deterministic demo attestor key** (`Signet Demo Attestor`, `0x95a43b72b13762bff78b54795a6147b839f48c7`).
- Tamper detection is real cryptography: any edit to any field except `signature`/`raw` recovers a different signer and fails. The demo attestor key is published in source, so anyone *could* forge a demo proof — that is why demo proofs carry the **Demo proof** label and are not real-world proofs.
- No account, network connection for X, extension or API key is needed. GitHub / Hacker News fetches require internet access from the server.

### Live Primus zkTLS mode (bring your own app)

Live mode uses the official browser SDK and the official Primus extension. It requires **desktop Chrome, Edge or Brave** with the [Primus extension](https://chromewebstore.google.com/detail/primus/oeiomhmbaapihbilkfkhmlajkeegnjhe) installed — the SDK drives the attestation through that extension, so mobile browsers are refused with a clear hint. The app pins `@primuslabs/zktls-js-sdk@0.3.16`.

1. Create an app in the **[Primus Developer Hub](https://dev.primuslabs.xyz)** and copy its `appId` and `appSecret`.
2. Add Primus templates for the sources you want: X can use the public **“X Account Ownership”** template (`2e3160ae-8b1e-45e3-8c59-426366278b9d`, used automatically if `PRIMUS_TEMPLATE_X` is unset). GitHub and Hacker News need custom templates whose response contains the claim fields Signet reads — camelCase/snake_case, string numbers and nested wrappers are normalised, and `account_age_years` is derived from `created_at` / `created` if absent.
3. Create `.env` in the project root (see `.env.example`). Never commit it.
4. Restart the server. `/api/status` reports `configured: true`, and the **Live Primus** tab becomes available on the mint page.

```dotenv
PRIMUS_APP_ID=your-app-id
PRIMUS_APP_SECRET=your-app-secret
PRIMUS_ENV=production            # or development
# PRIMUS_TEMPLATE_X=2e3160ae-8b1e-45e3-8c59-426366278b9d
PRIMUS_TEMPLATE_GITHUB=your-github-template-id
PRIMUS_TEMPLATE_HACKERNEWS=your-hn-template-id
# Optional, demo mode only: raises GitHub's anonymous rate limit
# GITHUB_TOKEN=
PORT=8787
```

**What happens in a live mint** (`src/lib/livePrimus.ts`):

1. Browser: `new PrimusZKTLS().init(appId, "", { platform: "pc", env })` — the SDK is initialised with the **public** `appId` only.
2. Browser: `generateRequestParams(templateId, recipient, { attMode: { algorithmType: "proxytls", resultType: "plain" }, timeout: 180000, closeDataSourceOnProofComplete: true })`.
3. Browser → `POST /api/primus/sign` with those params. **The app secret never leaves the server.** The endpoint checks that the request targets the configured `appId` and an allowlisted template before calling the SDK signer with `PRIMUS_APP_SECRET`.
4. Browser: `startAttestation(signedRequestStr)` — the Primus extension opens the source site (e.g. X) so you sign in and the attestation is produced inside the extension.
5. Browser builds the envelope: decodes `raw.data` into allowlisted claims, computes the tier, records `attestor`, `issuedAt` (attestation timestamp), `expiresAt` (+30 days) and embeds the raw attestation.
6. Browser → `POST /api/verify`. The server re-checks everything, including `verifyAttestation(raw)` from the official SDK, and returns the report. Only then is the credential stored in the passport.

Development vs. production: `PRIMUS_ENV=development` uses Primus' development attestor and environment; the verification allowlist expects the matching attestor address (`0xe02b…0a73` development, `0x5Ed3…8C14d` production). If the attestor does not match the server's environment configuration, the issuer check fails closed.

---

## Architecture

```
F:\prim
├─ index.html                  Vite entry
├─ src/
│  ├─ main.tsx, App.tsx        Router + providers
│  ├─ styles.css               Full design system (ivory paper / ink green / wax crimson / brass)
│  ├─ components/              SealMark, IdentitySeal, TemplateGlyph, Badges, CredentialCard,
│  │                           VerifyReportView, ProfileCard, Layout
│  ├─ pages/                   Home, Mint, Passport, Credential, Verify, Share, Lab, Setup, NotFound
│  ├─ state/                   StatusContext (server status), PassportContext (localStorage passport)
│  └─ lib/
│     ├─ templates.ts          Templates, claim specs, tier rules, handle validation, formatting
│     ├─ proofs.ts             Envelope types, demo sign/verify, Primus raw parsing, share tokens,
│     │                        tamper helpers, live + demo verification
│     ├─ crypto.ts             Demo attestor, canonical JSON, Primus attestor/extension constants
│     ├─ livePrimus.ts         Browser live attestation flow + SDK error translation
│     ├─ api.ts                Typed fetch wrapper for the API
│     ├─ format.ts, hooks.ts, labels.ts, types.ts
├─ server/
│  ├─ index.ts                 Express API + static `dist/` hosting + SPA fallback
│  └─ demo.ts                  Public GitHub / HN fetchers, X simulator, cache, DemoFetchError
├─ tests/                      Vitest suites (templates, proofs, demo, livePrimus)
├─ .env.example                Live-mode configuration template
└─ dist/                       Production build (`npm run build`)
```

**Stack:** React 19 · React Router 7 · Vite 8 · TypeScript 5.9 · ethers v6 · lucide-react · Express 5 · `@primuslabs/zktls-js-sdk` 0.3.16 · dotenv · Vitest · tsx.

### API

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | `{ ok: true, service: "signet" }` |
| `GET /api/status` | Live-mode status: `configured`, `appId` (public id only), template ids present, `env`, `extensionId`, `sdkVersion`, `serverTime`. Never returns the secret. |
| `GET /api/demo/fetch/:template?handle=…` | Fetches (or simulates) a public profile for demo mode. Returns `claims`, `fullClaims`, `optionalKeys`, `source`, `profile`, `snapshot`, `fetchedAt`. Errors: `400` invalid handle, `404` unknown template/user, `429` GitHub rate limit, `502` upstream failure, `504` timeout. |
| `POST /api/verify` | Body `{ proof }` where `proof` is an envelope object or a string (JSON, `/p/…` link, `/verify?proof=…` link, token). Always returns a `VerificationReport` for well-formed input; `400` for unreadable input. |
| `POST /api/primus/sign` | Body `{ signParams }`. `503` when live mode is unconfigured, `403` for wrong appId / non-allowlisted template, `400` for invalid JSON, `500` on signing failure. |

All API responses use `Cache-Control: no-store` where sensitive; the app sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` and disables `X-Powered-By`. JSON bodies are limited to 2 MB. In production (`dist/` present) any non-API `GET` falls back to `index.html` so deep links and share links work on refresh.

### Passport storage

- Stored **only in this browser's `localStorage`** under `signet.passport.v1`: `{ identity: { address, createdAt }, credentials, activity }`.
- The identity is a random local address generated on first mint; **no private key is generated, stored or needed**. Revocation/recovery does not exist — export a JSON backup before clearing browser data.
- Share tokens are base64url-encoded JSON of the signed envelope — self-contained, not stored server-side. Anyone with the link can read the revealed claims.
- Share links use `/p/<token>`; the host's origin is irrelevant to verification, which is why the parser accepts any URL containing `/p/<token>` or `proof=<token>`.

---

## Trust model & caveats

- **Demo proofs are not Primus proofs.** They are signed by a deterministic, publicly known key in `src/lib/crypto.ts` purely to simulate an attestor. They prove the flow and detect casual edits; they carry no real-world trust. The verifier and UI label them “Demo proof”.
- **The demo attestor can be forged by anyone** who reads this repository. Its signature check is real, but its trust anchor is public.
- **Sample handles are examples**, not claims about real people. Sample credentials are synthetic.
- **Demo fetches:** Signet's server makes outbound requests only to `api.github.com` and `hacker-news.firebaseio.com` (plus Google Fonts loaded by the browser for typography). X is not contacted in demo mode. A profile handle is validated before any request (no SSRF), and only the fixed per-template endpoint is constructed.
- **Verification is server-side in the UI.** The pure functions in `src/lib/proofs.ts` can also run in the browser, but the app posts to `/api/verify` so the server's template allowlist and SDK verification are authoritative.
- **Live mode** depends on Primus' infrastructure, the extension and your Primus templates. Attestation only succeeds when the Primus network and the data source (e.g. X) respond, and the app secret must stay on the server. Only the public `appId` is shipped to the browser via `/api/status`.
- **No database, accounts or sessions.** Removing a credential from the passport only affects your browser; verifiers only trust signed data, not local state.
- **Freshness** relies on the device clock for demo proofs; live proofs use the attestation timestamp. A static exported proof expires after its validity window and can never be “refreshed” without a new attestation.

---

## Configuration

Copy `.env.example` to `.env` and fill what you need (all values are optional):

| Variable | Default | Used by | Meaning |
| --- | --- | --- | --- |
| `PRIMUS_APP_ID` | — | server | Enables live mode together with `PRIMUS_APP_SECRET`. Sent to the browser via `/api/status`. |
| `PRIMUS_APP_SECRET` | — | server only | Signs live attestation requests in `POST /api/primus/sign`. Never exposed. |
| `PRIMUS_ENV` | `production` | server + browser | `production` or `development`; selects the Primus environment and expected attestor. |
| `PRIMUS_TEMPLATE_X` | public X template | server allowlist | Template id for X; defaults to `2e3160ae-8b1e-45e3-8c59-426366278b9d` once live mode is configured. |
| `PRIMUS_TEMPLATE_GITHUB` | — | server allowlist | Custom GitHub template id (required to mint GitHub credentials live). |
| `PRIMUS_TEMPLATE_HACKERNEWS` | — | server allowlist | Custom Hacker News template id (required to mint HN credentials live). |
| `GITHUB_TOKEN` | — | server (demo) | Optional token that lifts GitHub's unauthenticated 60 req/h limit to 5,000 req/h for demo profile reads. Only sent to GitHub. |
| `PORT` | `8787` | server | API / production web server port. |

Template ids must be at least 8 characters; shorter or empty values are ignored.

---

## Scripts

| Script | What it runs |
| --- | --- |
| `npm run dev` | Concurrently: Express API with `tsx watch` (`:8787`) + Vite dev server (`:5173`, proxies `/api`). |
| `npm run dev:web` / `npm run dev:server` | Run either half alone. |
| `npm run build` | `tsc --noEmit` then `vite build` into `dist/`. |
| `npm start` | Serve the API and built `dist/` (if present) with `tsx server/index.ts`. Run `npm run build` first. |
| `npm test` / `npm run test:watch` | Vitest (Node environment). |

---

## Tests

`npm test` runs 103 tests:

- **`tests/templates.test.ts`** — handle validation and normalisation, source URLs, revealed/hidden claim splits, all tier ladders, `isValidLevel`, formatting and age math.
- **`tests/proofs.test.ts`** — demo issuance and verification (all six checks), selective disclosure keeping the computed tier, tamper detection for claim / recipient / expiry, structure validation, freshness and clock-skew rules, sample credentials, share-token round trips and parsing, Primus raw decoding (string/number coercion, wrapped payloads, derived account age), live envelope binding, allowlist enforcement and the “invalid signature fails closed” path against the real SDK.
- **`tests/demo.test.ts`** — mocked `fetch` coverage for GitHub (real shape, missing fields, clamping, 404, 429 with reset time, 502, 504, network failure, `GITHUB_TOKEN` header) and Hacker News (real shape, HTML stripping, `null` user → 404, upstream failures), X simulation without network, handle validation, caching and cache-bypass behaviour.
- **`tests/livePrimus.test.ts`** — the browser live flow with a mocked SDK and API: init → generate params → server sign → attestation → verify, X in development env, Hacker News decoding, disabled/no-template/mobile guards, SDK error-code translation (`00006` missing extension, `00003` concurrent session, `00010`/`00002` timeout, generic errors), signing/verification failures with stage + hint, and rejected reports.

The live signature path can only be tested negatively without real Primus credentials and the extension (garbage signatures are rejected by the SDK); the positive live flow requires the setup above. Demo mode is covered end to end, and the same six-check engine runs for live proofs.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| GitHub profile returns “rate limit was reached” (HTTP 429) | The server's shared IP hit GitHub's 60 req/h anonymous limit. Wait until the reset time shown, use Hacker News, or set `GITHUB_TOKEN` in `.env` and restart. |
| Live Primus tab is disabled / `/api/primus/sign` returns 503 | `PRIMUS_APP_ID` and `PRIMUS_APP_SECRET` are missing or the server was not restarted. Run `npm run build` only for UI changes; restart `npm run dev` / `npm start` after editing `.env`. |
| “No live Primus template is configured for github” | Add `PRIMUS_TEMPLATE_GITHUB` (and/or `PRIMUS_TEMPLATE_HACKERNEWS`) from the Primus Developer Hub. |
| “The Primus extension wasn't detected” | Install the Primus extension in desktop Chrome / Edge / Brave and reload; mobile browsers are not supported for live attestations. |
| A live proof fails the issuer/attestor check | The attestor address in the signature does not match the server's `PRIMUS_ENV`/template configuration (e.g. development attestation verified against production settings). |
| `npm start` has no UI | Run `npm run build` first; `npm start` serves the API alone when `dist/` is missing. |
| Port already in use | Change `PORT` (server) or stop the process using `8787` / `5173`. |

---

## Credits

Built on **[Primus Labs zkTLS](https://primuslabs.xyz)** — [documentation](https://docs.primuslabs.xyz) · [Developer Hub](https://dev.primuslabs.xyz) · [browser SDK](https://www.npmjs.com/package/@primuslabs/zktls-js-sdk). Signet is an independent demo project and is not affiliated with Primus Labs.
