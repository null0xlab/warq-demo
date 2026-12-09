# WarQ — live judge demo

WarQ turns any physical product into a verifiable digital warranty. A shop issues
a QR sticker per product, records the sale in seconds, and the customer opens the
warranty page by scanning — no app and no account required.

This repository is a **static, zero-cost, judge-ready demo** of the production
WarQ application. It keeps the real product's concept, UI, flows, database schema
and feature set, but replaces the Express + PostgreSQL + Firebase backend with
code that runs entirely in the browser. There is no server to start, no paid
service and no real customer data.

> Everything is honest: what is real, what is simulated and what could not be
> replicated is documented in [`DEMO_MAPPING.md`](./DEMO_MAPPING.md) and inside the
> app under **Judge guide → Production vs Demo**.

---

## Live demo

| Target | URL |
| --- | --- |
| GitHub Pages (live) | <https://null0xlab.github.io/warq-demo/> |

The demo is built and hosted entirely on GitHub Pages, so the base path is
`/warq-demo/`, selected by the `VITE_BASE_PATH` environment variable.
`public/404.html` keeps deep links (such as `/warq-demo/scan/<CODE>`) working.

---

## Architecture

```mermaid
flowchart TD
  subgraph Browser
    UI["React UI (unchanged from production)\nmain.jsx · chat-board.jsx · report-* · ui-enhancements.jsx"]
    ADAPTER["src/api.js — single data adapter\n(identity + mutation broadcast)"]
    BACKEND["src/demo/backend.js — ported route handlers\n(server/index.js + chat-support.js)"]
    REPO["src/demo/firestore.js — Firestore-compatible repository\n(port of server/db/postgres.js)"]
    DB[("PGlite — real PostgreSQL 18 in WebAssembly\nIndexedDB: idb://warq-demo")]
    AUTH["src/demo/auth.js\nPBKDF2-SHA256 accounts + sessions (localStorage)"]
    QR["src/demo/qr-payload.js\ncompressed QR payload + CRC-32"]
    SYNC["src/realtime.js\nBroadcastChannel cross-tab sync"]
  end
  PROXY["Optional external AI endpoint\n(only if VITE_AI_PROXY_URL is set)"]
  PAGES["GitHub Pages static hosting"]

  UI --> ADAPTER --> BACKEND --> REPO --> DB
  UI --> AUTH
  UI --> QR
  UI <--> SYNC
  BACKEND -. "AI chat (optional)" .-> PROXY
  UI -. static bundle .-> PAGES
```

### How the data layer works

1. `src/api.js` is the only place the UI talks to. It resolves the signed-in
   identity and forwards each call to `src/demo/backend.js`.
2. `handleApi()` implements the production endpoints (same names, same payloads,
   same error codes) against `src/demo/firestore.js`.
3. The repository is the original server's Firestore-compatible shim, so the
   ported route handlers barely changed.
4. The database is **PGlite** — PostgreSQL 18 compiled to WebAssembly — running
   the **same DDL** as production, persisted to IndexedDB. Reloading the page
   keeps your data. **Reset demo data** rebuilds the seed.
5. Each printed QR embeds a deflate-compressed warranty payload plus a CRC-32
   checksum, so the public page renders even with no database at all.

### First-load preparation

The first visit in a browser must download and compile the PostgreSQL WebAssembly
engine, create the database and seed the sample data. The gate shows a transparent
progress panel while that happens instead of a static "preparing" button:

- a stage label that names the **real current step** — engine → PostgreSQL start →
  schema → existing-data check → seeding → QR signing → verification;
- a bar and a percentage that only reach 100% after the work actually finishes;
- `Elapsed mm:ss` and a remaining-time estimate that is re-calibrated from the
  measured stage timings recorded on each successful run, so it sharpens over time;
- one line of plain language describing what the current step is doing.

Most stages report precise progress. The engine compile blocks the main thread and
reports nothing, so during that window the bar advances on a self-calibrating
estimate and never appears frozen. The panel is only shown after 600 ms, so a
returning visitor — whose data already exists — sees the gate enable almost at once
with a brief **Demo ready!** note rather than a progress bar. Screen readers get a
polite status announcement per stage, not one per second.

If preparation cannot finish — for example the engine download is blocked or stalls
— the panel stops, explains what failed and offers **Try again**, which restarts
from a clean state. The gate is never left loading forever.

---

## Demo credentials

All seeded accounts are verified and ready to use.

**Shopkeepers and customers** sign in with the normal **email + password** form
on the home screen (or click **Skip and explore the sign-in page** on the first
screen):

| Role | Sign in with (email) | Password |
| --- | --- | --- |
| Shopkeeper — Rahman Electronics (Dhaka) | `rahman@warq.demo` | `warq1234` |
| Shopkeeper — Chattogram Mobile Zone | `ctg@warq.demo` | `warq1234` |
| Shopkeeper — Sylhet Home Appliance (no access) | `sylhet@warq.demo` | `warq1234` |
| Customer — Nusrat Jahan | `nusrat@warq.demo` | `warq1234` |
| Customer — Tanvir Ahmed | `tanvir@warq.demo` | `warq1234` |

**The administrator** does not use the email form. Open the Admin sign-in page at
`#/admin` (for example <https://null0xlab.github.io/warq-demo/#/admin>) and sign
in with the **Admin ID**:

| Role | Sign in with (Admin ID) | Password |
| --- | --- | --- |
| Administrator | `warq-admin` | `admin1234` |

The sign-in screen and the Judge guide both show these credentials. You can also
switch between any role from the floating **Judge guide** without signing out.

If a sign-in is ever rejected, open the Judge guide and choose **Reset demo
data** to rebuild the seeded accounts, then try again.

Seeded data: 3 shops, 6 accounts, 15+ customers, 56 QR codes (40 sold across
active / expired / no-warranty / voided states), warranty claims, chat history,
notifications, payments and audit logs.

---

## 3-minute judge walkthrough

1. **Open the app.** The first screen explains WarQ in two lines. On a first visit
   the gate shows a live progress panel while the in-browser database and sample
   data are prepared (see *First-load preparation* above) and enables
   **Start demo as a shopkeeper** the moment it is ready. The floating **Judge
   guide** (bottom-right) ticks off steps as you go. The dashboard also shows the
   **AI Preview** cards, each badged **Implemented** (computed from live data) or
   **Preview** (heuristic projection).
2. **Requests → create a QR warranty.** Add a product, customer and warranty
   duration, then generate the QR folder. Open it to see the QR image and
   printable warranty card.
3. **Open the public warranty page.** Scan the code from the app or open
   `#/scan/<CODE>`. The page needs no account and shows the live countdown. It
   also works from the embedded QR payload with no database.
4. **Submit a claim.** On the public page click **Raise a warranty claim**; or
   switch to a **Customer** in the Judge guide and use the customer portal's
   **Scan & claim** tab.
5. **Review the claim as the shop.** Switch to **Administrator** → **Claims**
   tab and approve / reject / resolve it. Switch back to the customer to see the
   updated timeline.
6. **Try the Chat Board.** Ask the assistant a warranty question, then open
   **Chat with Admin**. Open a second tab to see cross-tab realtime sync.
7. **Run a sandbox payment.** Subscription tab → pick a plan → pay with a test
   card. The checkout is labelled **“Sandbox — no real payment”**.
8. **Check the admin console** — users, orders, pricing, claims, support queue
   and platform analytics. Finish with **Production vs Demo** in the Judge guide.

---

## Local run

Requires Node 20+ and npm.

```powershell
npm install
npm run dev
```

Open http://localhost:5173. To validate the database schema and seed without a
browser:

```powershell
npm run db:schema:check
node scripts/check-seed.mjs
node scripts/check-api.mjs
```

Production build and preview:

```powershell
npm run build
npm run preview
```

End-to-end smoke tests (Playwright, desktop + 375px):

```powershell
npm run test:smoke:install
npm run test:smoke
```

---

## Deployment

### GitHub Pages (the only target — already live)

The demo is deployed and running at <https://null0xlab.github.io/warq-demo/>.
To reproduce it from scratch:

```powershell
git init -b main
git add .
git commit -m "WarQ demo"
gh repo create null0xlab/warq-demo --public --source=. --remote=origin --push
gh api -X POST repos/null0xlab/warq-demo/pages -f build_type=workflow
```

The workflow in `.github/workflows/deploy.yml` runs `npm run build` with
`VITE_BASE_PATH=/warq-demo/` and publishes `dist` to Pages. That base path is the
only build difference from a local run. `public/404.html` redirects deep links
such as `/warq-demo/scan/<CODE>` back into the hash router, so refreshing any
deep link works.

There is no server component and no environment secret to configure: the whole
application is a static bundle plus the GitHub Actions build.

### AI assistant (optional)

The assistant works out of the box using a deterministic local rule set that
answers from your own shop data, and every reply is labelled with its source.
If you host your own AI endpoint, point `VITE_AI_PROXY_URL` at it and rebuild;
leave it empty (the default) to stay fully offline.

---

## Honest limitations

- **Email and SMS are not sent.** Verification and reset codes are generated
  locally and shown on screen, clearly labelled as demo-only.
- **Payments are not real.** The bKash/Nagad checkout is a sandbox simulator with
  test cards and a permanent “no real payment” banner.
- **The first load in a browser is the slow one (about 5–8 seconds).** Almost all
  of it is downloading and compiling the ~10 MB PostgreSQL WebAssembly engine and
  running `initdb` inside the tab, and roughly 2.5–3 seconds of that is a single
  main-thread stall that cannot be avoided while the engine stays on the main
  thread. That is exactly why the gate shows a live, per-stage progress panel
  rather than hiding the wait. Returning visits reuse the stored database and are
  ready in about a second. Web Worker and OPFS variants were measured and
  rejected: a worker plus `idb://` was roughly 100× slower to seed (each statement
  triggers a full filesystem flush), `relaxedDurability: true` made persistence
  unreliable across reloads, and `opfs-ahp://` failed on the very first run.
- **Data is per-browser.** Records live in IndexedDB on your device; there is no
  shared backend, so two different devices do not see the same data. Cross-tab
  sync uses a `BroadcastChannel` and works within one browser.
- **The warranty claim / customer role is an extension.** It is not part of the
  original production product; it was added so the demo can show the full
  customer journey end to end, and it is disclosed as such.
- **AI replies are local.** The demo ships with no AI backend, so the assistant
  answers from a deterministic rule set built from your own data. Point
  `VITE_AI_PROXY_URL` at your own endpoint to use a live model instead.
- **No linter or type checker.** The production WarQ codebase has none either;
  the gates are the Vite production build and the Playwright smoke suite.
- **This demo never writes to the production WarQ codebase.** The original
  project at `E:\WarQ` is untouched.
