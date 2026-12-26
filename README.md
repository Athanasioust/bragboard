# Bragboard

A mobile-first board game scoreboard for you and your friends. Log games in about 10 seconds, then argue about the stats: Elo ratings, head-to-head records, streaks, achievements and a yearly Wrapped.

- Anyone with the link can view everything. Only the admin can add, edit or delete.
- Installable as an app on Android and iPhone (PWA), works offline for viewing.
- Built with React, Vite, TypeScript, Tailwind CSS, Recharts and Supabase. Hosted on GitHub Pages.

**Live:** https://athanasioust.github.io/bragboard/

## Run locally

```bash
npm install
cp .env.example .env   # add your Supabase URL and anon key
npm run dev            # http://localhost:5173/bragboard/
```

Without a `.env` the app starts in **demo mode** with sample data (edits are kept in memory only), which is handy for trying it out.

Other scripts:

```bash
npm test         # unit tests (Vitest)
npm run build    # type-check and production build into dist/
npm run preview  # serve the production build
npm run icons    # regenerate PWA icons from public/favicon.svg
```

First-time setup of Supabase, the admin account, GitHub Pages and phone install: see [SETUP.md](SETUP.md).

## How the numbers work

- **Winners and ranks** come from the scoring type: highest score wins, lowest score wins, win/loss (tap the winners) or co-op (the team wins or loses together). Ties share a rank (1, 1, 3) and can produce several winners. You can override the result by hand.
- **Ratings** are Elo, starting at 1000, computed in the browser from the full history (never stored). Each game is split into pairwise matchups by rank, ties count as half a win, and K = 32 is divided by (players − 1). In win/loss games only winner-vs-loser pairs count. Co-op games don't change ratings.
- **Wins, win rate, streaks and head-to-head** use competitive games only. **Games played** includes co-op games, and co-op team win rates are shown per game.
- **Achievements** are computed from history too. To add one, append a definition to `ACHIEVEMENTS` in [`src/lib/achievements.ts`](src/lib/achievements.ts).
- The **Live Achievement Feed** (`#/feed`) lists every unlock, newest first. It is computed from history as well, and refreshes every minute while open. Times are when the game was logged, and are left out for games added on a later day.

## Project layout

```
src/lib/          scoring, Elo, stats, achievements, Wrapped, import/export (pure functions + tests)
src/state/        data loading, offline cache, auth, writes
src/pages/        one file per screen
src/components/   layout, charts and shared UI
supabase/         schema.sql: tables, RLS policies, seed games
```
