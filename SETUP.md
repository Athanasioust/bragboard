# Bragboard setup

Follow these steps once, in order. It takes about 15 minutes.

You will end up with:

- a Supabase project (database + login) that stores everything,
- one admin account (you) that can add and edit data,
- the app live at **https://athanasioust.github.io/bragboard/**, installable on phones.

Until steps 1–7 are done, the app runs in **demo mode**: sample data, edits not saved.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com> and sign in (GitHub login is fine).
2. Click **New project**.
3. Pick your organization, name it `bragboard`, set a database password (save it in your password manager; you won't need it for the app), and choose the region closest to you.
4. Click **Create new project** and wait about a minute until it's ready.

## 2. Run the database SQL

1. In the project, open **SQL Editor** (left sidebar).
2. Click **New query**.
3. Open [`supabase/schema.sql`](supabase/schema.sql) from this repo, copy **all** of it, and paste it into the editor.
4. Click **Run**. You should see "Success. No rows returned".
5. Check: open **Table Editor**. You should see `players`, `games`, `sessions`, `session_players` and `app_admin`, and `games` should hold Clank!, Clank! Catacombs, Ticket to Ride and Four Souls.

The SQL is safe to run again later. It won't duplicate anything.

If the app later shows no data and the browser console shows `401` / `permission denied for table ...`, the table grants are missing: run the latest `schema.sql` again.

## 3. Create your admin user

1. Open **Authentication → Users**.
2. Click **Add user → Create new user**.
3. Enter your email and a strong password, and tick **Auto Confirm User**.
4. Click **Create user**.
5. Click the new user and copy its **User UID**. It looks like `3f8a2c1e-....`.

## 4. Make that user the admin

1. Go back to **SQL Editor → New query**.
2. Paste this, replacing the UUID with the one you copied:

   ```sql
   insert into public.app_admin (user_id)
   values ('PASTE-YOUR-USER-UID-HERE')
   on conflict (singleton) do update set user_id = excluded.user_id;
   ```

3. Click **Run**.

How it works: every table has Row Level Security. Anyone can read. Inserting, updating and deleting are only allowed when `public.is_admin()` is true, and that function checks the logged-in user against this one-row `app_admin` table. The table itself can't be read or changed through the API. To change the admin later, run the same SQL with another UID.

## 5. Turn off public sign-ups

Nobody else needs an account, so block new ones:

1. Open **Authentication → Sign In / Providers** (on older dashboards: **Authentication → Providers** or **Settings**).
2. Turn **off** "Allow new users to sign up".
3. Click **Save**.

Even if someone did sign up, they still couldn't write anything (they're not the admin). This just keeps the user list clean.

## 6. Copy your API keys

1. Open **Project Settings → API Keys** (or **Project Settings → API** / **Data API** on older dashboards).
2. Copy:
   - the **Project URL**, e.g. `https://abcdefghijkl.supabase.co`
   - the **anon / public** key. If your project shows a **publishable** key (`sb_publishable_...`) instead, use that.

Both values are safe to put in a public website. The database is protected by the RLS rules from step 4, not by keeping these secret. **Never** use the `service_role` or secret key in the app.

## 7. Add the keys to GitHub

1. Open <https://github.com/Athanasioust/bragboard/settings/secrets/actions>.
2. Click **New repository secret** and add:
   - Name `VITE_SUPABASE_URL`, value: your Project URL
3. Click **New repository secret** again and add:
   - Name `VITE_SUPABASE_ANON_KEY`, value: your anon/publishable key

Or from a terminal in this folder:

```bash
gh secret set VITE_SUPABASE_URL --body "https://abcdefghijkl.supabase.co"
gh secret set VITE_SUPABASE_ANON_KEY --body "your-anon-key"
```

## 8. Enable GitHub Pages

1. Open <https://github.com/Athanasioust/bragboard/settings/pages>.
2. Under **Build and deployment → Source**, choose **GitHub Actions**. (This may already be set.)
3. Open the **Actions** tab, click **Deploy to GitHub Pages**, then **Run workflow** to rebuild with your new keys. Every later push to `main` deploys automatically.
4. After about a minute the app is live at **https://athanasioust.github.io/bragboard/**.

## 9. Log in and set things up

1. Open the app and go to **Settings** (gear icon at the top on a phone).
2. Tap **Admin login** and sign in with the email and password from step 3. It should say **Admin** with a green shield.
3. Go to **Players** and add your friends, each with a color and an emoji.
4. Tap **Log** and record your first game.

Friends just open the link: they can see everything but can't edit.

## 10. Install on your phone

**Android (Chrome)**

1. Open https://athanasioust.github.io/bragboard/ in Chrome.
2. Tap the **⋮** menu, then **Add to Home screen** (or **Install app**).
3. Tap **Install**. Bragboard now opens full screen from its own icon.

**iPhone / iPad (Safari)**

1. Open https://athanasioust.github.io/bragboard/ in **Safari** (other iOS browsers may not offer this).
2. Tap the **Share** button (square with an arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.

Once opened, the app works offline for viewing, showing the data from the last time it was online.

---

## Running locally

```bash
cp .env.example .env    # then paste your URL and key into .env
npm install
npm run dev             # http://localhost:5173/bragboard/
```

## Good to know

- **Free tier pausing:** Supabase pauses free projects after about a week without any activity. If the app says it can't load data, open the Supabase dashboard and click **Restore project**.
- **Backups:** Settings → Export JSON downloads everything. Do this now and then.
- **Forgot the admin password:** in Supabase, **Authentication → Users**, open your user and send a password recovery email, or delete the user, create a new one, and repeat step 4 with the new UID.
