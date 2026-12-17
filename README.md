# AESAStudy — GitHub Pages + Supabase

This repository contains the existing AESAStudy React frontend and its Supabase integration.
The existing interface is retained; GitHub Actions builds `app/` and deploys `app/dist` to GitHub Pages.

## Repository layout

- `.github/workflows/deploy-pages.yml` — builds and publishes the application.
- `app/` — React + TypeScript frontend, PWA assets, Supabase client and offline storage.
- `supabase/` — database migration, configuration and Edge Function source code.
- `.gitignore` — excludes local environment files, build output and credentials.

The academic source export, practice-question CSVs, answer-key seed data and local import utility are intentionally **not included** in this public deployment repository. Academic content has already been imported into Supabase. Keep the original import archive in a private backup; do not publish answer-key source files.

## GitHub Actions variables

In **Repository Settings → Secrets and variables → Actions → Variables**, configure:

- `VITE_SUPABASE_URL` = `https://tsimjqbfnwtnexvuzcqf.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY` = the project's `sb_publishable_...` key

These are browser-side public configuration values. Never add a Supabase `sb_secret_` or service-role key to the frontend, repository variables prefixed `VITE_`, or GitHub Pages.

## Publish

1. Put the contents of this repository at the root of the GitHub repository (do not put them inside another nested folder).
2. In **Settings → Pages**, select **GitHub Actions** as the deployment source.
3. Push to the `main` branch or manually run **Deploy AESAStudy to GitHub Pages** from the Actions tab.
4. The workflow builds the `app/` directory and publishes `app/dist`.

Expected project URL: `https://iheanacho-prog.github.io/AESAStudy/` (assuming the owner is `iheanacho-prog` and repository name is `AESAStudy`).

## Supabase services

The website is hosted by GitHub Pages. Supabase provides authentication, PostgreSQL data, storage, realtime features and server-side Edge Functions. The publishable key is intended for browser use; database access must be protected by Row Level Security and server-side authorization.

The Edge Function source files are in `supabase/functions/`. Deploy or update them separately with the Supabase CLI after linking this folder to the project. Do not commit local Supabase access tokens or secret keys.

## Local development

Copy `app/.env.example` to `app/.env.local`, fill in the public project URL and publishable key, then run:

```bash
cd app
npm install
npm run dev
```

Do not commit `.env.local` or any secret key.
