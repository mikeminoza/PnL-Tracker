# Easier MT5 setup: one prebuilt EA and a pairing code

Status: draft for approval · 2026-12-03

## Why

Connecting MetaTrader 5 takes five steps today (`src/app/mt5.tsx`). Two of them put people off:

- **Compiling**: the app hands out `PnLTrackerSync.mq5` source, so people have to open MetaEditor and press F7.
- **Moving a secret**: the sync key (`pnl_` + 48 hex characters) is either baked into a per-person file or pasted into
  the EA's Inputs tab. Both mean getting something from the phone onto the PC.

The ask was "the easiest way to sync your trades with your account". Success: someone who has never seen the EA goes
from nothing to trades arriving in about a minute, without MetaEditor and without copying a key anywhere.

Who it's for: Lotling users who trade on MT5 desktop or a MetaQuotes VPS.

## Goals

- One `.ex5` file that works for every user. No MetaEditor, no compiling.
- Pairing by reading a short code off the MT5 chart and typing it into the app.
- The app confirms which MT5 account was connected (login and server).
- Disconnecting in the app makes the EA show a fresh code, so re-pairing needs no reinstall.
- EAs already running with a sync key keep working unchanged.

## Non-goals

- Connecting with the investor password through a cloud service.
- Listing the EA on the MQL5 Market.
- MT5 phone apps (they can't run EAs) and MT4.
- Removing the "Allow WebRequest" step (MT5 always requires it).
- Changing what the EA sends or how it builds a trade from deals.

## Anti-goals

- A stranger receiving someone else's trades by guessing a code.
- Plain sync keys or pairing secrets stored on the server.
- A demo account's trades flowing into the journal without the person approving that account.

## Constraints

- **No MT5 on the development PC.** The `.ex5` is compiled on the owner's MT5 computer by a script. MQL5 changes can't be
  compile-checked before that run.
- The EA only has the project's publishable key (signed-out access). Server logic goes in `security definer`
  functions, like `mt5_ingest` today.
- Migrations are run by hand in the Supabase SQL Editor, in order. Until the new one is run, the app must say so
  instead of failing (the README's existing pattern for buddies).
- Expo SDK 58; the website is a static export on Vercel with a catch-all rewrite (`vercel.json`).
- No test runner in the project. Checks are `npm run typecheck`, `npx expo lint`, a web export, and a browser check.
- **MetaQuotes VPS:** nobody can see a chart on the VPS, and files an EA writes are not carried over when you migrate
  (per MQL5 forum replies). The EA's inputs are carried over.

## Approaches

| | How it works | Trade-off |
| --- | --- | --- |
| **A. Code on the chart → typed in the app** (picked) | The EA asks the server for a code and shows it on the chart; the person types it into the app; the EA picks up its key. | Nothing to type in MT5, and the app can confirm the account. Costs more: the EA polls while it waits, and guesses need a rate limit. |
| B. Code in the app → typed into the EA's inputs | The app shows a code; the person pastes it into the EA's Inputs tab. | Simpler server, no polling. But the Inputs tab is the fiddly part this removes, and the app can't confirm which account connected. |
| C. Keep the per-person `.mq5` with the key inside | Status quo. | Rules out a prebuilt file, so compiling stays. |

Picked **A**: it removes both painful steps, and it's the only one where the app sees which account is joining before
any trades arrive.

## Design

### What the person does

1. **Download the EA.** On the website, a button downloads `LotlingSync.ex5`. On a phone, the screen shows the
   website's download address to open on the computer, with Copy and Share.
2. **Add it to MT5.** File › Open Data Folder › MQL5 › Experts, drop the file in, then Navigator › Expert Advisors ›
   Refresh. No compiling.
3. **Allow WebRequest** for the project address (unchanged, with its Copy box).
4. **Drag LotlingSync onto any chart** and press OK. The chart shows a large code, such as `K7P2-QX9M`, and the line
   "Enter this code in Lotling: Account › Connect MetaTrader 5".
5. **Type the code into the app** and press Connect. The app says "Code accepted for account 51234567
   (ICMarkets-Live)". Within a few seconds the code disappears from the chart, the chart says it's connected, and the
   terminal appears under Connected terminals.

**On a MetaQuotes VPS** (my call): the person creates a sync key in the app's "Using a MetaQuotes VPS?" section and
pastes it into the EA's `SyncKey` input before migrating, as today, but with the prebuilt `.ex5`. Inputs survive
migration; a key file and a chart code don't. A VPS terminal without a key still asks for a code and prints it in the VPS
journal, so it can be paired from there, but the app doesn't suggest that route.

### Database: new migration `supabase/migrations/20261204000000_mt5_pairing.sql`

**`mt5_pairings`**: one row per code waiting to be used.

| Column | Notes |
| --- | --- |
| `id` | uuid primary key |
| `code` | 8 characters from the buddy alphabet (`0-9`, `A-Z` without I, L, O, U), unique |
| `secret_hash` | SHA-256 hex of the EA's poll secret, unique. The plain secret is never stored. |
| `mt5_login` | bigint, the MT5 account number |
| `mt5_server` | text, at most 64 characters, the broker server name |
| `user_id` | null until claimed; references `auth.users` with `on delete cascade` |
| `created_at`, `expires_at` | expires 15 minutes after creation, and again 15 minutes after it's claimed |
| `claimed_at` | null until claimed |
| `delivered_at` | null until the EA first collects its key |

**`mt5_pair_failures`**: `(user_id, at)`, one row per wrong code typed, for the rate limit.

Both tables have row level security on, no policies and no grants. Only the functions below touch them.

**Functions** (all `security definer`, `set search_path = ''`). Problems the person can fix are raised with
`hint = 'mt5'`, and the app shows that sentence as it is (the buddies pattern).

- **`mt5_pair_start(p_login bigint, p_server text)`**, for anon and signed-in callers. Returns
  `{code, secret, expires_at}`.
  - Deletes expired rows, claimed or not.
  - Leaves other waiting codes for the same account alone. Each EA keeps its own code until it's used or expires, so
    two EAs waiting on one account (two charts, or a desktop and a laptop) never cancel each other's codes.
  - Refuses a sixth waiting code for the same login and server: "Too many codes are waiting for this account. Remove
    the EA from extra charts, or wait 15 minutes."
  - Refuses when 1,000 codes are already waiting: "Lotling is busy. Try again in a few minutes."
  - The code uses the buddy generator (5 random bits per character from `gen_random_uuid()`, retried on a clash).
  - The secret is two UUIDs as hex, about 244 random bits.
- **`mt5_pair_claim(p_code text)`**, for signed-in callers only. Returns `{login, server}`.
  - The code is upper-cased with dashes and spaces dropped; the app also maps typed O to 0 and I or L to 1.
  - 10 or more wrong codes from this user in the last hour: "Too many tries. Wait an hour and try again."
  - An unknown, expired or already used code records a failure and says: "That code didn't match. Check the code on
    the MT5 chart; codes last 15 minutes." The message is the same in all three cases, so it reveals nothing.
  - On a match, sets `user_id` and `claimed_at`, and moves `expires_at` to 15 minutes from now.
- **`mt5_pair_poll(p_secret text)`**, for anon callers. Returns `{status}`, where `status` is `waiting`, `expired` or
  `paired`. A `paired` reply also carries `sync_key`. **It's safe to repeat**, so a lost reply never leaves the EA
  without its key or the account with a key nobody holds:
  - The key is worked out from the secret: `pnl_` + the first 48 hex characters of
    SHA-256(`lotling-sync-key:` + secret). This is the app's key format. The server stores only hashes, so it can't
    rebuild the key without the EA sending the secret.
  - First collection: inserts the key's SHA-256 into `sync_keys`, with the claimer's `user_id` and the label
    `MT5 <login> · <server>` cut to 60 characters. Sets `delivered_at` and returns the key.
  - Repeat collection (the first reply was lost): returns the same key, as long as it's still in `sync_keys`. If it was
    disconnected in the meantime, the reply is `expired`.
  - The row is deleted at expiry (15 minutes after the claim), by the clean-up in `mt5_pair_start`.
  - An unknown secret returns `expired`.
  - If the EA never collects (MT5 was closed), the claim expires and no sync key is ever made.

`mt5_ingest` is unchanged. Keys made by pairing are ordinary sync keys: they appear in the app's list and can be
revoked.

### The EA: `LotlingSync`, version 2.00 (source stays in `src/lib/mt5-ea.ts`)

- **Inputs:** `SyncKey` (leave blank to pair with a code; filled in, it works as today), `HistoryDays`,
  `CheckEverySeconds`.
- **Key storage:** the file `Lotling\key-<login>.txt` in the terminal's `MQL5\Files`. Keys are kept per MT5 account
  login, so each account (a demo, say) is approved on its own.
- **Timer:** every 3 seconds while pairing, and every `CheckEverySeconds` once paired.
- **Pairing**, when there's no key for the current login:
  1. Call `mt5_pair_start`.
  2. Draw the code on the chart (chart label objects in the top-left corner: a large code and one line of
     instructions) and print it to the Experts tab.
  3. Every 3 seconds, first check whether the key file has appeared (another EA in the same terminal paired the same
     account) and use it if so. Otherwise call `mt5_pair_poll`. The secret is kept in memory only, so a restarted EA
     asks for a new code.
  4. On `paired`: save the key, remove the labels and sync straight away.
  5. On `expired`: start again with a new code.
  6. A network error doesn't drop the code; the EA tries again on the next tick.
- **Check-in:** when there's nothing new to send, the EA calls `mt5_ingest` with an empty list every 5 minutes. That's
  how it learns about a disconnect, and how the app knows the terminal is still running. `last_used_at` therefore means
  "last seen", and the app labels it that way.
- **Disconnected in the app:** on the next send or check-in, `mt5_ingest` answers "Unknown sync key" (errcode `28000`).
  The EA deletes its key file and goes back to pairing. A key typed into the inputs is never deleted; the EA reports the
  problem on the chart instead.
- **WebRequest blocked** (error 4014): the fix appears on the chart as well as in the Experts tab.
- **Account switch:** the key is looked up by the current login on every cycle.
- **While syncing:** a one-line chart comment, e.g. "Lotling: syncing account 51234567 · last sync 14:02".
- **Sync position:** it keeps the existing `PnLTracker.Synced.<login>` global variable, so moving from the old EA
  doesn't resend a year of history (the server would skip it anyway).
- **Unchanged:** how a trade is built from deals and what's sent. Sending changes only in where the key comes from and in
  the empty check-in.

### The app: Connect MetaTrader 5 screen (`src/app/mt5.tsx`)

- The five steps above. Step 5 has a code field, formatted like buddy codes (`XXXX-XXXX`), a Connect button, and the
  "Code accepted" line with the login and server. After a claim, the screen reloads the terminal list a few times over
  about 15 seconds so the new terminal shows up.
- "Your sync keys" becomes **Connected terminals**, showing the pairing label and "last seen". **Revoke** becomes
  **Disconnect**, with the message "Its EA stops sending trades and shows a new code within 5 minutes. Trades already
  sent stay in your account."
- A collapsed **Using a MetaQuotes VPS, or prefer a sync key?** section keeps today's create-key flow, with VPS
  instructions (paste the key into the EA's `SyncKey` input before migrating) and the `.mq5` source download for
  people who want to read it.
- Before the migration is run, Connect says the database needs the latest update (same detection as buddies).
- **Download address:** on the web, the current site's origin + `/LotlingSync.ex5`. On a phone, a new optional
  `EXPO_PUBLIC_SITE_URL` provides it. Without it, the screen says to open Lotling in a browser on the computer.
- Pairing code helpers go in `src/lib/mt5-pairing.ts`, reusing `normalizeCode` and `formatCode` from
  `src/lib/buddy.ts`.

### Build and hosting

- **`npm run ea:build`** runs `scripts/build-ea.mjs` on the MT5 computer:
  1. Imports `src/lib/mt5-ea.ts` (Node 24 strips the types).
  2. Fills in the Supabase address and publishable key from `.env.local`, with no sync key.
  3. Writes `ea/LotlingSync.mq5`.
  4. Compiles it with `MetaEditor64.exe /compile:<file> /log`. The path comes from the `METAEDITOR` variable, defaulting
     to `C:\Program Files\MetaTrader 5\MetaEditor64.exe`.
  5. Fails unless the log reports 0 errors, then copies the result to `public/LotlingSync.ex5`.
- `public/LotlingSync.ex5` is committed. The web export copies `public/` into `dist/`, and Vercel serves the file ahead
  of the catch-all rewrite. Both are to be confirmed with a local `expo export -p web`.
- The README says to rerun `npm run ea:build` whenever `mt5-ea.ts` changes.

## Left to the builder

- Exact wording, the chart labels' sizes and positions, and the layout of step 5.
- The small JSON-reading helpers in MQL5.
- How `scripts/build-ea.mjs` reports progress.

## Risks

- The first compile happens on the owner's machine, so MQL5 mistakes show up there. The build script prints the
  compiler's errors so they can be fixed from its output.
- Flooding `mt5_pair_start` can fill the 1,000 waiting slots and refuse pairing for a while. That's acceptable at this
  scale.
