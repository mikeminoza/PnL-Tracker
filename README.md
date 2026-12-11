# Lotling

A mobile trading journal: log closed trades and see your profit and loss by period, by day, by setup and in R.
Built with Expo (SDK 58), React Native and Expo Router, with Supabase for accounts and storage. Runs on iOS, Android
and the web.

## Features

- **Accounts**: email and password, or continue with Google. Password reset by email, and "Change password" in the
  Account tab.
- **Log a trade**: a quick capture of symbol, long or short, entry, exit, quantity, **stop loss** and close date. Net
  P&L and R update live as you type.
  - **More details** folds away the multiplier, fees, **setup tags**, **mistake tags** and a note. It opens by itself
    when a trade already uses them, and on save if one of them needs fixing.
  - A symbol you've traded before starts with that trade's size, multiplier and fees (until you type your own).
  - Tags can wait for the end-of-day review in the Calendar.
- **Works offline**: every change saves on the phone instantly and uploads in order when the connection returns. A
  strip above the tabs shows anything still waiting, and anything the server refused.
  When the connection drops, a popup says what still works (and, signed out, that signing in needs the internet),
  with **Try again** to re-check; it turns into a short “Back online” when the connection returns.
- **Overview**:
  - A **Today** card showing today's P&L on a track from your daily loss limit to your daily goal.
  - Net P&L for the last 7 / 30 / 90 days, **any month**, **any year** or all time, with an equity curve. Month and
    Year step back and forward, and the label opens a picker showing every month's P&L.
  - Win rate, profit factor, **average R**, **expectancy**, average win and loss, best and worst day, **max
    drawdown** and the **longest win and loss streaks**.
  - A **breakdown** by symbol, setup, mistake, weekday or long vs short.
- **Calendar**: a month grid shaded green or red by daily P&L, the trades for any day, weekly totals, and a **daily
  journal** (a pre-market plan and an end-of-day review). Days with notes get a dot. Tap the month name to jump to any
  month or year. Each week's total opens its report card.
  - **Tag your trades**: above the journal, the day's trades with no setup yet, each with one-tap setup and mistake
    tags (your own most used first, then starters like Breakout or Chased). **Other…** opens the trade to type one.
    A trade tagged there stays in the list until you leave the day, so a wrong tap can be undone.
- **Trades**: every trade grouped by day, with R and tags, filterable by symbol, tag or note, and by **month or
  year**, with the total for what's shown.
- **Insights**: what your own trades say, as short sentences with the numbers behind them, over 30 days, 90 days or
  all time. **Costing you**: the worst setup, the costliest mistake, trades after 2 losses in a row, losses without a
  stop, the worst weekday, symbol or side, trades past the Nth of the day, losses bigger than wins. **Working for
  you**: the best setup, weekday and symbol, winners that pay for losers. Each comes with something to try.
  - Findings start at 10 trades; a setup, day, symbol or side needs 5 trades (a mistake 3), and anything worth less
    than 2% of all the money traded is left out as noise.
  - The Overview shows the top finding of the last 90 days in a card that opens the full screen.
- **Report card**: a week or a month at a glance, from **Report** on the Overview or the Calendar. Net P&L against the
  period before, the main numbers, the best and worst trades, the best setup, the costliest mistake, and a
  **discipline grade**. Share it as text (on desktop browsers it's copied to the clipboard).
  - **If you'd followed your rules**: the same trades replayed with each of your rules applied (stop at the loss
    limit, stop after 3 losses in a row, skip trades tagged with a mistake, only trade with a stop), and all of them
    at once, showing what each would have made or saved and how many trades it would have kept you out of.
- **Cooldowns** (`src/lib/cooldown.ts`): 3 losses in a row on one day start a **15-minute cooldown** (another loss in
  the same run starts it again); crossing the daily loss limit starts one that lasts **until midnight**.
  - While one runs, the mascot naps, the Overview shows a card with the time left, and the Log a trade screen says
    so.
  - A trade logged for today during a cooldown starts with the **During cooldown** mistake tag. It can be taken off
    (for a trade taken before the break that's only being logged now).
  - MT5 trades that arrive during a cooldown get the tag automatically, so the breakdown, the rule simulator and the
    challenges show what trading through a break cost. A trade's time is when it reached the app: moments after the
    close for MT5, when it was logged for trades typed in.
  - The phone works this out itself. MT5 trades count once the app syncs (when it opens or comes back to the front),
    not while it's closed.
  - On the phone, a notification fires the moment the third loss in a row is saved, once per day.
- **Home-screen widget** (iOS and Android, needs an installed build, not Expo Go): today's P&L, the trades count, the
  room left before your loss limit, this week's days as green and red bars, and any cooldown. From 3 PM it says what's
  left (trades to tag, then the review) and a tap opens the Calendar. On iPhone the cooldown counts down live and the
  widget changes by itself at 3 PM and midnight; on Android it shows when the break ends and refreshes when the app
  opens. With the Face ID lock on, it shows no numbers.
  - iPhone medium size: today on the left; this week's total, its bars and the top insight on the right.
  - iPhone Lock Screen: a line ("+$120.50 today"), a ring of the loss limit used with today's P&L in it, or a card
    with today's P&L and what's left. Numbers are hidden while the phone is locked.
- **Avatar, levels and challenges** (see [Levels and challenges](#levels-and-challenges) below):
  - A short, chubby mascot in a space helmet, at the top of the Overview and on the empty screens. Its sprout
    grows into a flower as you level up, and its face follows your day: calm with no trades yet, happy on a green day,
    excited at your goal, focused on a red day, worried after the loss limit or a losing run, napping during a
    cooldown, and sleepy after a week away. It blinks, winks now and then when happy, and has starry eyes for level-ups.
  - Four poses: standing, waving (the opening animation, empty screens, green days), cheering with both arms up
    (level-ups, the daily goal) and scratching its helmet while it plans (no trades yet).
  - 10 levels, from Rookie to Legend. Most XP comes from discipline; green weeks, days at your goal and profit
    milestones add some too. Losses never take XP away, and trading more earns nothing.
  - A **rank badge** around the avatar that changes with level: Iron, Bronze, Silver, Gold (with sparkles),
    Diamond, and Legend (a slowly turning rainbow ring). The full figure stands in a glow of the same colour.
  - A **speech bubble** on the Overview: one short line from your own day, most urgent first (the loss limit, a
    losing run, the goal, a missing morning plan or evening review, today's trades still without a setup, how close
    the next level is, a warning on your worst weekday, the top insight, this week's challenges).
  - It has a name (Lotling unless you rename it).
  - Idle life: a squash-and-stretch bounce, a swaying sprout, blinks, glances and winks.
  - Three **weekly challenges**, new every Monday, and 13 **badges**, each with its own medal: a notebook for
    Dear diary, a shield for Safety first, a flame for Habit formed, a diamond for Six figures, and so on.
  - **20 costumes**, each a complete set (outfit, hat, props, visor tint) with its own **signature move**. The move
    plays when you tap the mascot, when you pick the costume, every few seconds while it's idle, and in the opening
    animation. See [Costumes](#costumes) below.
  - A short **opening animation** (the mascot pops in, its sprout grows, it does its costume's move) and a
    celebration on each new level or badge. Both are skipped when the device's Reduce Motion setting is on, and a tap
    skips the opening.
- **CSV import**: works with any broker's export. Columns are matched by name and you can correct them. US and
  European dates and `$1,234.50`-style numbers are understood. Rows that match trades you already have are skipped, and
  rows that can't be read are listed with their line number.
  - **One row per trade** (entry and exit price) or **one row per buy or sell** (fills, the way most brokers export
    executions). A file with a plain price column and no exit price is read as fills.
  - Fills are paired per symbol in time order (newest-first files are turned round). A trade runs from flat back to
    flat: adds and partial exits average into its entry and exit prices, so its P&L is exact, and a fill that flips the
    position closes the trade and opens the other way. Positions still open at the end of the file are left out and
    listed, and so is a "sell to close" with nothing open before it.
  - Whether a file writes decimals with a dot or a comma is worked out from the numbers that can only be read one way,
    so `1.075` stays 1.075 (a forex price) unless the file is clearly European (`1.234,50`).
  - **Paste a table**: rows copied from a spreadsheet or a broker's website (header line included) go through the same
    import. They arrive tab-separated. On iOS 16+ the system asks to allow pasting; a refusal reads as an empty
    clipboard, so the message covers both.
  - **Open with Lotling** (iOS and Android builds): a CSV, TSV, HTML or Excel file can be opened straight from Files,
    Mail or a browser's downloads ("Open in" or the share sheet's app row on iOS, "Open with" on Android). `app.json`
    declares the document types (`ios.infoPlist`, not opened in place, so iOS hands over a copy in `Documents/Inbox`,
    deleted once read) and an Android `VIEW` intent filter for `content://` links with those MIME types.
    `src/app/+native-intent.tsx` keeps the file link (`src/lib/incoming-file.ts`) instead of routing it, the root layout
    opens the import screen (after sign-in if needed), and the import screen reads it. This changes the native app, so
    it needs a new build; over-the-air updates can't add it.
- **MetaTrader 5**: an Expert Advisor sends closed positions automatically (MT5 desktop only), or import MT5's history
  report (HTML or Excel). The EA is one ready-made file: put it on a chart and type the code it shows into the app, with
  nothing to compile and no key to copy. MT5 trades use the broker's own profit + commission + swap, and are never
  stored twice. See [MetaTrader 5](#metatrader-5) below.
- **Daily goal and loss limit**: set them in Account. On the phone, a notification fires the moment a saved trade
  takes today past either line, once per day each.
- **Face ID / fingerprint lock** (phone only, per device): asks when the app opens or returns after 30 seconds away.
  The phone's passcode works as a fallback.
- **Dark theme**: near-black layers, mint green for gains and actions, coral for losses, Inter with tabular figures,
  pill controls and a floating tab bar.
- **Motion**:
  - Headline figures count up, and the equity curve draws itself in when the range changes.
  - Press and drag the chart to scrub through each day's total.
  - Breakdown and today bars grow into place, the segmented thumb slides, and buttons ease in when pressed.
  - All of it is skipped when the device's Reduce Motion setting is on.

## How the numbers work

```
gross = (exit − entry) × quantity × multiplier      (sign flipped for shorts)
net   = gross − fees
risk  = |entry − stop| × quantity × multiplier
R     = net ÷ risk
```

- **Multiplier**: `1` for shares and crypto, `100` for US equity options, and the point value for futures (`50` for ES,
  `2` for MNQ).
- **MT5 trades** skip the formula. Net P&L is the broker's own profit + commission + swap, because forex P&L can't be
  converted to the account currency from prices alone. Their R uses price distance: (exit − entry) ÷ |entry − stop|.
- **Win rate** leaves break-even trades out.
- **Profit factor** is gross profit ÷ gross loss.
- **Expectancy** is the average net per trade.
- **Average R** only counts trades that have a stop.
- **Max drawdown** is the largest drop from a high point of running P&L, measured on end-of-day totals for the chosen
  period. Running P&L starts at zero, so a period that opens with losses counts as a drawdown too.
- **Streaks** follow the order trades closed (by day, then the order they were logged). Break-even trades neither
  extend nor break a run.
- The **discipline grade** in the report card scores how you traded, not what you made. It's the average of these
  checks: trades with a stop, trades with no mistake tagged, days inside your loss limit (only when a limit is set),
  and trading days with a written plan in the journal. A is 90% or more, B 80%, C 70%, D 60%, and F below that.
- A trade with two setup tags counts under both in the setup breakdown.

## Levels and challenges

Everything is worked out from your trades, journal and loss limit (`src/lib/game.ts`), like the report card. There are
no extra tables, it works offline, and history logged before the feature existed counts too.

**XP**

| For | XP |
| --- | --- |
| Each weekly challenge finished | 50 |
| All three in one week (bonus) | 50 |
| Each day with a pre-market plan in the journal | 10 |
| Each day with an end-of-day review | 10 |
| Each trading day where every trade has a setup (from 8 December 2026) | 5 |
| Each trading day inside your loss limit (when one is set) | 5 |
| Each green week (net profit, at least 3 trades) | 20 |
| Each day you reach your daily goal (when one is set) | 10 |
| Each badge | 50 |

Losses never subtract XP. Fully tagged days count only from 8 December 2026, when tagging moved to the review, so
adding that row didn't hand out XP for old history or move anyone's level.

**Levels**: Rookie (0), Apprentice (100), Trader (300), Pro (600), Veteran (1,000), Ace (1,500), Master (2,200),
Grandmaster (3,000), Market Wizard (4,000), Legend (5,500). A month of steady journaling lands around level 5.

**Ranks**: Iron (levels 1–2), Bronze (3–4), Silver (5–6), Gold (7–8, with sparkles), Diamond (9) and Legend (10, a
rainbow ring that turns). The **Levels & ranks** screen (tap the rank chip or "See all levels & ranks" on the Progress
screen) lists every rank and level with its XP, what's new there (a rank, a sprout stage, costumes), and where you
are, with the XP still to go.

**Weekly challenges**: three a week, picked for you from where last week was weakest. Each challenge scores by how
much last week points at it: risk habits weigh most (a 3-loss run, days past the loss limit, trades without a stop),
then journaling (losing trades without a note, trading days without a plan or review, untagged setups), then results
(a red week, a missed goal). A little randomness seeded by the week's date breaks ties, so a clean week still gets a
varied set. Last week's three never come straight back, and "Respect the limit" and "Hit your goal" only come up
when a limit or goal is set. A targeted pick says why on the Progress screen ("Picked for you: 3 of 8 trades last
week had no stop."). The three are locked the first time they're shown, so logging or editing last week's trades
mid-week doesn't swap them. Challenges run Monday to Sunday and their progress is live until Sunday ends: logging a
trade without a stop undoes "Stop on every trade".

- Stop on every trade (at least 3 trades)
- Name every setup (at least 3 trades)
- Plan ahead: a pre-market plan on 3 days
- Look back: an end-of-day review on 3 days
- Respect the limit: inside the daily loss limit on every day you trade (at least 2 days; needs a limit set)
- No tilt: never 3 losses in a row on one day (at least 3 trades)
- Learn from losses: a note on every losing trade (at least 2)
- Green week: finish the week in profit (at least 3 trades)
- Hit your goal: reach the daily goal on at least one day (needs a goal set)

**Challenges from your data**: from the week of 7 December 2026, when the four weeks before show a costly pattern,
the first of the three challenges is aimed at it, and two from the list above fill the rest. The pattern that lost
the most money wins:

- Sit out (a weekday): no trades that day, at least 3 trades on other days. Done once the day has passed.
- Leave (a symbol) alone: no trades in that symbol, at least 3 trades in others.
- Bench (a setup): no trades with that setup tag, at least 3 trades.
- (N) trades a day, tops: never more than N trades on one day, trading on at least 2 days. N is the cap that would
  have saved the most.
- Honor the cooldown: no trades during a cooldown, at least 3 trades.

A pattern needs at least 4 trades behind it, and a weekday, symbol or setup can't be more than 60% of the trades, so
no challenge amounts to "stop trading". The same kind of pattern never comes two weeks running. Earlier weeks keep the
challenges they always had, so past XP and levels don't change.

**Badges**: First entry, Dear diary (journal on 10 days), Prepared (a plan on 5 trading days in a row), Perfect week,
Challenger (10 challenges), Straight A (an A for discipline on a week's report card), Safety first (a stop on 50 trades
in a row), Iron discipline (20 trading days in a row inside the loss limit), Centurion (100 trades), Habit formed
(journal on 50 days), and three for all-time net P&L: In the green (+$1,000), Five figures (+$10,000) and Six figures
(+$100,000).

### Costumes

One costume at a time, each a complete set with its own move (`src/components/costumes.tsx`). Tapping the mascot
also makes it say the costume's line.

| Costume | Signature move | Unlocks |
| --- | --- | --- |
| Hoodie | waves hello | from the start |
| Astronaut | jetpack liftoff, smoke on the ground | level 2 |
| Bunny | hop hop, ears flopping, with a carrot | level 2 |
| Chef | flips a pancake in front of its face | level 3 |
| Detective | inspects with a magnifier (a big magnified eye) | level 3 |
| Cowboy | spins a lasso over the hat | level 4 |
| Scientist | shakes a flask until it bubbles and goes poof | level 4 |
| Pirate | rocks like a ship and raises the cutlass; the parrot flaps | level 5 |
| Ninja | throws a spinning shuriken | level 5 |
| Rockstar | guitar solo with music notes | level 6 |
| Dino | roars with claws up, tail wagging | level 6 |
| Wizard | casts a sparkle burst from the wand | level 7 |
| Viking | raises the mug, foam flying | level 7 |
| Samurai | draws the katana and slashes, with a slash trail | level 8 |
| Knight | raises the sword behind the shield, with a gleam | level 8 |
| Superhero | flies up fist first, cape fluttering | level 9 |
| King | raises the scepter in a sparkle burst | level 10 |
| Ghost | floats up, arms out: "Boo!" | badge: Dear diary |
| Angel | flaps its wings and rises, feathers drifting | badge: Perfect week |
| Banker | tosses coins and bills into the air | badge: In the green (+$1,000) |

Moves are keyframed over `a` = 0 → 1 (arm angles, body shift, tilt and scale, plus effects like the slash trail),
using the helpers in `src/components/mascot-kit.tsx`. During a move the arms come in front of the helmet so props held
up stay in view, and the full figure has headroom above it for moves that rise.

**The avatar's look** (costume and name) is saved on the Supabase account's profile (`user_metadata.pnl_avatar`), so
it follows you to every device without a table or a migration. Looks saved before costumes existed map to the
nearest costume (a space suit becomes the astronaut, armor the knight, and so on). It saves on the phone first and uploads when it can. Which levels and
badges have been celebrated is remembered per device; the first check on a device records where you are without a
celebration.

## Profile

**Account › Edit profile** sets the name you go by and an optional photo. Without a name of your own, the app shows the
name from Google, or the part of your email before the @. Without a photo, or while it can't load, your avatar shows
in its place.

- The name and the photo's file name are saved in the account's user metadata (`user_metadata.pnl_profile`), like the
  avatar's look, so they follow you to every device.
- A photo is cropped square around the middle and shrunk to 512 × 512 on the phone, then uploaded as a JPEG to the
  `profile-photos` storage bucket at `<user id>/<random id>.jpg`. Changing or removing it deletes the old file, and
  deleting the account deletes your photos first.
- The bucket is public so the app can show a photo from its address alone. Addresses have a random part and are only
  shown to their owner, and only the owner can add or remove files in their folder.
- Needs `20261211000000_profile_photos.sql` (below) for photos, and a new build of the app: the photo picker
  (`expo-image-picker`) and resizer (`expo-image-manipulator`) are native modules.

## Accountability buddies

Pair up with a friend under **Account › Accountability buddies** and keep each other disciplined, without showing each
other any money, and race each other on a weekly leaderboard.

**What a buddy sees**, and nothing else: your mascot (its name and costume, always with a calm face, since its mood
follows your P&L), your level and rank, this week's discipline grade from the report card, how many of this week's 3
challenges you've finished, your **disciplined days** streak, and when that card was last updated. Never P&L, trades,
tags, notes, the journal, your limits or your email. The Buddies screen shows your own card as they see it.

**Disciplined days**: trading days in a row, counting back from the most recent, that stayed inside your daily loss
limit (when one is set) and never had 3 losses in a row. Days without trades neither count nor break it.

**Weekly leaderboard**: once a buddy has a card, the Buddies screen ranks you and your buddies for the week. Most of
the week's 3 challenges done comes first, then the better discipline grade, then the longer disciplined-days streak;
anyone level on all three shares a place. It starts over every Monday, and a card still on last week counts as nothing
done yet this week. It ranks discipline only, never money, and uses the same cards, so it shares nothing new
(`src/lib/leaderboard.ts`).

**Pairing**: each person has one invite code, 8 letters and numbers (no I, L, O or U; a typed O, I or L reads as 0, 1
or 1), valid for 7 days. **Share invite** sends the code and a `pnltracker://buddy?code=…` link that opens the screen
with the code filled in (in an installed build; in Expo Go, type the code). Anyone with the code can pair up until it
expires; **Make a new code** cancels the old one. Up to 10 buddies each. **Remove** unpairs you on both sides.

**Keeping it current**: the card is worked out on the phone from data already there (`src/lib/buddy.ts`) and saved a
few seconds after anything on it changes, at most about once a minute, and again when the app comes back after 12
hours. Failures are silent and retried on the next change. It's self-reported: the server stores what the app sends.

**Set it up**: in the Supabase **SQL Editor**, run `supabase/migrations/20261203000000_buddies.sql` once, after the
other three. It adds:

- `buddy_cards`: one card per person. Row level security lets the owner write it and only the owner and their buddies
  read it.
- `buddy_invites`: one code per person, readable only by its owner. Codes are made server-side.
- `buddy_links`: each pairing stored once from each side; each person reads only their own rows.
- `create_buddy_invite`, `accept_buddy_invite` and `remove_buddy`: the only way to make codes and to pair or unpair.
  They check for your own code, expired or unknown codes, existing pairs and the 10-buddy limit.

Until it's run, the Buddies screen says the database needs the latest update, and the app skips saving the card.
Deleting an account removes its card, its code and its pairings with everyone (through `ON DELETE CASCADE`).

## How data is stored and synced

Supabase (Postgres) holds the data, with row level security so each user can only reach their own rows. The tables
are `trades`, `journal_entries`, `user_settings`, `sync_keys` (for the MT5 EA), and `mt5_pairings` and
`mt5_pair_failures` (for connecting the EA with a code).

The app keeps a copy on the device, plus an **outbox** of changes not yet confirmed by the server (`src/lib/store.ts`):

- Every change applies to the copy immediately and joins the outbox.
- The outbox uploads in order: right away, when the connection returns, when the app comes back to the foreground,
  and every 30 seconds while something is waiting. Uploads are upserts by id, so retrying is harmless.
- A download only happens once the outbox is empty. Anything changed during a download is laid back on top, so
  offline edits are never overwritten by an older server copy.
- Usually a download fetches only the rows changed since the last one (by `updated_at`, re-reading the last 10 minutes
  in case a slow save landed late), and row counts confirm nothing was deleted elsewhere. Everything is downloaded
  instead on the first sync, on pull to refresh or Retry, once a day, after the server refuses a change, and whenever
  the counts don't match or more than 1,000 rows changed.
- On the device, trades are saved a month to a key (`src/lib/chunks.ts`), so editing one rewrites only that month and
  no single value grows past what Android's storage can read back (about 2 MB).
- If the server refuses a change (for example a value it doesn't accept), that change is dropped from the outbox and
  shown in the strip. Missing tables or columns are treated as "try again later", so nothing is lost before a
  migration has been run.
- Signing out clears the device copy. If changes haven't uploaded yet, the app asks first. Signing out only signs out
  that device, and a session that ends some other way (expired, or ended elsewhere) keeps the device copy and any waiting
  changes for when the same account signs back in.

## Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in `supabase/migrations/` **in order**:
   1. `20261130000000_create_trades.sql`: trades, security rules, account deletion
   2. `20261201000000_risk_tags_journal_limits.sql`: stop price and tags, journal, daily limits
   3. `20261202000000_mt5_sync.sql`: MT5 fields, the one-row-per-position duplicate guard, sync keys, and the
      `mt5_ingest` function the EA calls
   4. `20261203000000_buddies.sql`: accountability buddies (cards, invite codes, pairings). See
      [Accountability buddies](#accountability-buddies)
   5. `20261204000000_mt5_pairing.sql`: connecting the MT5 EA with a code from its chart. See
      [MetaTrader 5](#metatrader-5)
   6. `20261210000000_trader_time_zone.sql`: dates MT5 trades by the trader's own day instead of the broker
      server's. The app saves the phone's time zone on the account; the EA (2.10 and later) sends close times in UTC
   7. `20261211000000_profile_photos.sql`: the storage bucket for profile photos. See [Profile](#profile)
3. Copy `.env.example` to `.env.local` and fill in the project URL and **publishable key** from **Connect**. Never
   put the secret key in the app.
4. Under **Authentication > URL Configuration**:
   - Set **Site URL** to `http://localhost:8081` while developing.
   - Add these **Redirect URLs**: `http://localhost:8081/**`, `exp://**` and `pnltracker://**`.

   If a link's redirect isn't on that list, Supabase sends the user to the Site URL instead.
5. Email confirmation is on by default. To skip it while testing, turn off **Confirm email** under
   **Authentication > Sign In / Providers > Email**.
6. Supabase's built-in email sender only sends a few emails per hour, and only to members of your Supabase
   organization. Add your own SMTP provider under **Authentication > Emails > SMTP Settings** before real users need
   confirmation and reset emails.
7. Give the emails the app's look: once custom SMTP is set up (step 6; the dashboard won't let you edit templates
   before that), paste each file from `supabase/templates/` into its template under
   **Authentication > Emails > Templates**, with these subjects:

   | Template | File | Subject |
   | --- | --- | --- |
   | Confirm sign up | `confirmation.html` | Confirm your email for Lotling |
   | Reset password | `recovery.html` | Reset your Lotling password |
   | Password changed (a security notification; turn it on there) | `password-changed.html` | Your Lotling password was changed |

   The mascot and logo in them load from `<Site URL>/email/` (the PNGs in `public/email/`), so they show once the
   Site URL is the deployed website. With `http://localhost:8081` the emails still work, without the pictures.

### Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), open **Google Auth Platform**:
   - Set up the consent screen with Audience **External**.
   - Add your Google account as a test user while the app is in Testing mode.
2. Create an OAuth client of type **Web application** with the redirect URI
   `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase, open **Authentication > Sign In / Providers > Google**, turn on **Enable Sign in with Google**, paste the
   client ID and secret, and save.

Google sign-in opens in the browser and returns through the redirect URLs above, so it works in Expo Go.

## MetaTrader 5

Everything is in the app under **Account › Connect MetaTrader 5**.

### Automatic: the Expert Advisor (MT5 desktop only)

The EA runs in **MetaTrader 5 for desktop** (Windows, or Mac with MetaQuotes' installer) or on a **MetaQuotes VPS**.
The MT5 phone apps can't run Expert Advisors. Trades placed from the phone still come through, as long as a desktop or
VPS terminal with the EA is logged in to the same account.

1. **Download `LotlingSync.ex5`** from the Connect MetaTrader 5 screen. On the website it's a download button; the phone
   apps show the address to open on the computer (set `EXPO_PUBLIC_SITE_URL` for that). There's nothing to compile.
2. In MT5: **File › Open Data Folder › MQL5 › Experts**, put the file there, then in the Navigator right-click
   **Expert Advisors › Refresh**.
3. **Tools › Options › Expert Advisors**: tick **Allow WebRequest for listed URL** and add your Supabase project URL.
   The EA says so on the chart if this is missing.
4. Drag **LotlingSync** onto any chart and press OK. The chart shows a code, such as `K7P2-QX9M`.
5. Type the code into the app and press **Connect**. Within a few seconds the chart says it's syncing, and the
   terminal appears under **Connected terminals**.

**How connecting works** (`supabase/migrations/20261204000000_mt5_pairing.sql`):

- The EA asks `mt5_pair_start` for a code (8 letters and numbers, the buddy alphabet) and gets a secret with it that
  only the EA holds. Codes last 15 minutes; the EA gets a new one when one runs out.
- The app's `mt5_pair_claim` links the code to the signed-in account and returns the MT5 account number and server.
  Wrong, expired and used codes get the same answer, and 10 wrong codes in an hour lock that user out for the hour.
- The EA asks `mt5_pair_poll` every 3 seconds. Once the code is claimed, it gets an ordinary sync key, labelled
  `MT5 <account> · <server>`. The key is worked out from the EA's secret, so asking again after a lost reply returns
  the same key; the server keeps only hashes.
- The EA saves the key in `MQL5\Files\Lotling\key-<account>.txt`, one per MT5 account, so each account (a demo one,
  say) is connected on its own. Several copies of the EA in one terminal share it.
- At most 5 codes wait per account and 1,000 overall.

**On a MetaQuotes VPS** there's no chart to read, and files the EA writes don't move with it. Open **Using a MetaQuotes
VPS, or prefer a sync key?** on the Connect screen, create a sync key, and paste it into the EA's **SyncKey** input
before migrating: inputs do move. The same section offers the EA's source (`LotlingSync.mq5`) for anyone who'd rather
compile it themselves.

What the EA does:

- **Timing:** every 30 seconds it sends positions closed since its last successful sync. The first run sends the last
  365 days (`HistoryDays` input).
- **Check-in:** with nothing new to send, it checks in every 5 minutes. That's how a terminal disconnected in the app
  finds out (it then shows a new code), and what the app's "last seen" shows.
- **Partial closes:** positions that are still open wait until they're fully closed.
- **How each trade is built:** deals are added up into one trade, with a volume-weighted entry and exit, the opening
  deal's stop loss, and profit + commission + swap + fee.
- **Safety:** it **never places, changes or closes trades**.

It calls the `mt5_ingest` database function with the project's publishable key and the sync key. The function looks
the key up by its SHA-256 hash (the plain key is never stored) and adds the trades to that key's owner. **Disconnect**
in the app deletes the key.

EAs set up before connecting with a code (`PnLTrackerSync`, with a key in their inputs) keep working unchanged.

### Building the EA

`public/LotlingSync.ex5` is built from `src/lib/mt5-ea.ts` with this project's Supabase address and publishable key in
it. On a Windows computer with MT5:

```bash
npm run ea:build
```

It writes `ea/build/LotlingSync.mq5`, compiles it with MetaEditor (`C:\Program Files\MetaTrader 5\MetaEditor64.exe`,
or wherever the `METAEDITOR` variable points), stops with MetaEditor's errors if there are any, and copies the result to
`public/`. **Run it again and commit `public/LotlingSync.ex5` whenever `mt5-ea.ts` changes**, and before the first
deploy: until the file exists, the download gives a "not found" page (`vercel.json` keeps the file out of the app's
catch-all rewrite, so a missing EA never downloads as the app's HTML).

### Manual: import an MT5 report

In MT5 desktop, open **History**, right-click, choose **Report** and save it as **HTML** or **Excel**. Then use
**Import** in the app. The account number is read from the report header, and each row of the Positions table becomes
a trade.

### No duplicates

Every MT5 trade is identified by `mt5:<account>:<position>`, and `trades` has a unique constraint on
`(user_id, external_id)`. So:

- The EA can resend history as often as it likes, and anything already there is skipped.
- Importing the same report twice, or a report covering positions the EA already sent (or the other way round), adds
  nothing new.
- The import screen refreshes from the server first and shows how many rows are already in the account before you
  import.

Editing an MT5 trade in the app only changes its stop, tags and note. Prices, volume and P&L stay as the broker
reported them.

## Run it

```bash
npm install
npx expo start
```

- **On your phone**: install **Expo Go** (it has to support SDK 58) and scan the QR code.
- **In a browser**: press `w`, or open http://localhost:8081.
- **Android emulator / iOS simulator**: press `a` or `i`.

Restart `npx expo start` after changing `.env.local`. Without Supabase values the app shows setup steps instead of
the sign-in screen.

**Expo Go limits:**
- Face ID needs a development build to show the app's own permission text. In Expo Go it uses Expo Go's.
- Local notifications work in Expo Go.
- The home-screen widget needs a development or preview build. Expo Go can't show it; the app skips it there.
- For installable builds, see [Ship it](#ship-it).

Checks:

```bash
npm run typecheck
npx expo lint
npx expo-doctor
```

## Ship it

### Android app

Every push to `master` runs `.eas/workflows/deploy-preview.yml` on Expo (the GitHub repo is linked to the Expo project
`@mikeminoza/pnl-tracker`):

- **Native code unchanged:** the push ships as an over-the-air update on the `preview` channel. Installed apps download
  it in the background and show "A new version of Lotling is ready" with a **Restart** button.
- **Native code changed** (a new native library, `app.json` changes, an Expo SDK upgrade): the workflow builds a new
  `preview` APK instead. Share its link from the Expo dashboard; people install it once, over the old one.
- Put `[eas skip]` in a commit message to push without touching phones.

Which one happens is decided by the native code's **fingerprint**. `app.json` uses it as the runtime version, so an update
only ever reaches builds that can run it.

The Supabase values for cloud builds and updates live in the `preview` environment on Expo, not in `.env.local`. After
changing them, run `npx eas-cli@latest env:push --environment preview --path .env.local`.

By hand, if needed: `npx eas-cli@latest build -p android --profile preview` for an APK, or
`npx eas-cli@latest workflow:run .eas/workflows/deploy-preview.yml` to run the workflow without pushing.

Free plan: 15 Android builds and 60 workflow minutes a month. Updates don't use builds.

**Home-screen widget**: it's native code (`expo-widgets`), so the first push after adding it builds a new APK rather
than an update. For iPhone, build with `npx eas-cli@latest build -p ios`. The iOS bundle ID is
`com.mikeminoza.pnltracker` and the widget shares data through the App Group `group.com.mikeminoza.pnltracker`; let EAS
set up the credentials and capabilities when it asks. Changing the widget's sizes in `app.json` (as adding the Lock
Screen ones did) also needs a new build.

### Website

Vercel builds `master` with `vercel.json`: a static export plus a rewrite, so links such as `/reset-password` load the
app. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel project, and add the site's
address to Supabase's **Site URL** and **Redirect URLs** (`https://<your-site>/**`).

Files in `public/` are served from the site's root, so the MT5 EA downloads from `https://<your-site>/LotlingSync.ex5`
(see [Building the EA](#building-the-ea)). For the phone apps to show that address, set `EXPO_PUBLIC_SITE_URL` to the
site's address in `.env.local` and in Expo's `preview` environment.

## Project layout

```
src/
  app/                       Expo Router screens
    _layout.tsx              root stack: fonts, splash, theme, signed-in / signed-out routing, lock screen
    sign-in.tsx              email + password and Google sign-in
    forgot-password.tsx      request a password reset email
    reset-password.tsx       set a new password (reset link, or "Change password")
    auth-callback.tsx        landing route for links back from Supabase on native
    (tabs)/_layout.tsx       bottom tabs; keeps the device and Supabase in sync
    (tabs)/index.tsx         Overview: today card, stats, equity curve, breakdowns
    (tabs)/calendar.tsx      Calendar and daily journal
    (tabs)/trades.tsx        Trades list
    (tabs)/account.tsx       Account, daily limits, lock, buddies, sign out, delete data
    trade.tsx                Log / edit trade (modal)
    import.tsx               CSV and MT5 report import (modal)
    mt5.tsx                  Connect MetaTrader 5: EA download, setup steps, code entry, connected terminals (modal)
    report.tsx               Weekly / monthly report card and sharing (modal)
    insights.tsx             Insights: what's costing you and what's working, over 30 / 90 days or all time (modal)
    progress.tsx             Avatar, level and XP, costumes, weekly challenges, badges (modal)
    levels.tsx               Levels & ranks: every rank and level, what each brings, where you are (modal)
    buddy.tsx                Accountability buddies: your invite code, adding a buddy, their cards (modal)
  components/                UI pieces: charts, rows, tags, today card, breakdown, sync strip, lock screen,
                             month / year picker…
    mascot.tsx               the avatar in SVG: faces, poses, sprout, rank badges, idle life, the move engine
    costumes.tsx             the 20 costumes, their props and signature moves
    mascot-kit.tsx           shared colours, path helpers, costume types and move easing
    badge-icons.tsx          a medal per badge, in its own colour and symbol
    intro.tsx, level-up.tsx  opening animation and the level / badge celebration
    game-cards.tsx           level header and this week's challenges for the Overview
    insight-card.tsx         one insight row, and the Overview's top-insight card
    offline.tsx              the no-internet popup and its short 'Back online'
    cooldown-card.tsx        the Overview card while a cooldown runs, and its countdown
    tag-review.tsx           the Calendar's "Tag your trades" card for the end-of-day review
    buddy-card.tsx           a buddy's card: mascot, level, grade, challenges, streak
  lib/
    store.ts                 offline-first data store and outbox sync with Supabase
    chunks.ts                splitting a long list into saved pieces and joining it back in order
    pnl.ts                   Trade type, P&L and R math, stats, drawdown, streaks, ranges, breakdowns, tags
    report.ts                report card periods, highlights, discipline grade, share text
    game.ts                  levels, XP, weekly challenges, badges, costume unlocks, the avatar's mood
    avatar.ts                the avatar's look (synced to the account profile), mood, speech line, celebrations
    quips.ts                 what the avatar says in its speech bubble
    cooldown.ts              cooldowns after a losing run or the loss limit, and tagging trades taken in one
    simulate.ts              the report's "If you'd followed your rules" replay
    insights.ts              findings from your trades: setups, mistakes, days, symbols, habits; the 90-day cache
    buddy.ts                 accountability buddies: the card, invite codes, keeping your card current
    csv.ts                   CSV parsing, column matching, row → trade conversion
    mt5-report.ts            MT5 history reports (HTML, incl. UTF-16, and Excel) → trades
    mt5-ea.ts                the Expert Advisor's MQL5 source (built into public/LotlingSync.ex5)
    mt5-pairing.ts           connecting the EA with the code on its chart; where the EA downloads from
    sync-keys.ts             create / list / revoke sync keys; save the EA source file
    motion.ts                count-up and draw-in helpers (respect Reduce Motion)
    auth.ts                  session, sign in / up / out, Google, password reset, delete account
    lock.ts                  Face ID / fingerprint lock
    notify.ts                local notifications for the daily goal, loss limit and losing streak
    supabase.ts, errors.ts, dates.ts, format.ts, sample.ts, theme.ts
  widgets/
    today-widget.ios.tsx     the iOS home-screen widget (SwiftUI through @expo/ui)
    today-widget.android.tsx the Android home-screen widget (Jetpack Compose through @expo/ui)
    today-props.ts           what the widget shows, worked out in the app, and its timeline
    publisher.ts             sends it to the widget whenever trades, the journal, limits or the lock change
supabase/migrations/         database schema and security rules, run in order
scripts/build-ea.mjs         npm run ea:build: compiles the MT5 EA into public/
public/                      files served from the website's root (LotlingSync.ex5, the emails' pictures)
supabase/templates/          the auth emails, to paste into Supabase (see Set up Supabase)
```

## Ideas for later

- CSV export and broker presets for the import
- Hold-time breakdown (needs entry and exit times on trades)
- Screenshots on trades (Supabase Storage)
- Sign in with Apple (required on the App Store when Google sign-in is offered)
- Open positions and partial exits; multiple accounts and currencies
- Broker auto-sync through Supabase Edge Functions

## Author

Made by Mike Arthur Miñoza.
