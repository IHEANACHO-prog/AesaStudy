# AESAStudy — GitHub Pages + Supabase migration

This project adapts the uploaded AESAStudy application to the same **hosted web app + installable PWA + optional Android Trusted Web Activity (TWA)** delivery model used by Literator.

## Frontend preservation

The existing React/TypeScript frontend is the master application. Its pages, component layouts, navigation structure, styles, colours, typography and visual presentation have been retained. The migration primarily changes the service/data layer, authentication integration, GitHub Pages routing, deployment configuration and offline support.

The app's API facade remains in `app/src/api/client.ts` so the current page components can continue using the same feature-level methods. Supabase is configured in `app/src/lib/supabase.ts`.

## Target architecture

- **GitHub Pages:** hosts the complete static React application at `https://iheanacho-prog.github.io/AESAStudy/` (assuming the repository is named `AESAStudy` under the `iheanacho-prog` account).
- **Supabase Auth:** student/instructor account sign-up, sign-in and session persistence.
- **Supabase PostgreSQL + Row Level Security:** courses, enrolments, topics, notes, practice items, examinations, attempts, analytics and discussions.
- **Supabase Storage:** uploaded lecture PDFs, media and profile avatars.
- **Supabase Edge Functions:** username-based sign-in, private answer-key access, practice grading, formal exam timing/submission, exam option management and administrator operations.
- **PWA:** installable on Android and Windows, with the service worker caching the app shell and static resources. IndexedDB stores downloaded course material, practice banks, selected media/PDF blobs and queued offline learning activity.
- **Android TWA:** optional APK generated from the deployed PWA using Bubblewrap, after the Digital Asset Links association is completed.

The website itself is hosted only on GitHub Pages. Supabase is the connected backend/database service, not a second website host.

## What is in this package

- `app/` — the retained React frontend with Supabase client integration and GitHub Pages/PWA changes.
- `supabase/migrations/` — PostgreSQL schema, RLS policies, storage buckets and role helpers.
- `supabase/functions/` — Edge Functions for authentication and protected server operations.
- `source-data/academic-content-seed.json` — sanitised academic content export, excluding student/instructor accounts, emails, password hashes, sessions and private user records.
- `source-data/*.csv` — the source academic CSV exports retained for traceability.
- `scripts/import_academic_content.py` — imports the content seed into a fresh Supabase project using a service-role key supplied only in the local terminal.
- `.github/workflows/deploy-pages.yml` — GitHub Actions deployment workflow.

## Academic content preserved in the seed

| Data | Records |
|---|---:|
| Departments | 1 |
| Levels | 4 |
| Courses | 10 |
| Topics | 70 |
| Lecture-note records | 70 |
| Media-resource records | 210 |
| Practice questions | 1,000 |
| Practice answer options | 3,378 |
| Practice answer keys | 1,000 |
| Existing exams | 2 |
| Existing exam questions | 2 |
| Existing exam options | 5 |
| Existing exam answer keys | 2 |

The content seed preserves original record IDs and their relationships. The import script resets PostgreSQL identity sequences after import.

### Source-data limitations identified

The uploaded project did not contain the actual PDF/image files referenced by some content records. In the seed, all 70 lecture-note PDF paths are empty, and all 140 image media rows have neither a stored file path nor a URL. The 70 YouTube video URLs are present. The migration preserves the records and metadata that exist; it cannot recreate missing binary files.

There is also a source naming discrepancy: the master courses/topics/questions include **EDA 447**, while one lecture-note CSV is labelled **EDA 433**. The source CSV is retained separately and has not been silently assigned to EDA 447. Resolve the intended course mapping before importing any additional EDA 433 notes.

User accounts, passwords, profile photos, enrolments, historic progress and historic exam attempts are not included in the sanitised content seed. Supabase Auth accounts must be created anew. Django password hashes are not copied into Supabase Auth by this migration.

## Setup — required before first deployment

### 1. Create the Supabase project

1. Supabase project `AESAStudy` is already created. Its project reference is `tsimjqbfnwtnexvuzcqf`.
2. Project URL: `https://tsimjqbfnwtnexvuzcqf.supabase.co`.
3. The public publishable key has been supplied for local configuration. For GitHub deployment, add it as the Actions variable `VITE_SUPABASE_PUBLISHABLE_KEY` (or as a repository Actions secret with the same name).
4. Keep the database password and any `sb_secret_` / service-role key private. Never place those secrets in the React app, a `VITE_` variable, GitHub Pages artifacts or a public repository.

### 2. Apply the database migration

Install the Supabase CLI, sign in and link the local repository to your project:

```bash
supabase login
supabase link --project-ref tsimjqbfnwtnexvuzcqf
supabase db push
```

Alternatively, paste and run `supabase/migrations/202612170001_initial_aesastudy.sql` in the Supabase SQL Editor.

### 3. Import academic content

Run the importer locally on Windows:

1. Extract the complete ZIP package to a folder.
2. Install Python 3 if it is not already installed: https://www.python.org/downloads/ (enable **Add Python to PATH** during installation).
3. In Supabase, open **Project Settings → API Keys → Secret keys** and copy the key beginning `sb_secret_`. Do not use the publishable key.
4. Double-click `IMPORT-AESAStudy-Windows.bat` in the extracted project folder.
5. Paste the secret key when prompted. The input is hidden, and the script does not save the key to a file or print it.

The importer also supports running manually with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set in the local terminal. A legacy `service_role` JWT remains supported for compatibility. New `sb_secret_` keys are sent in the `apikey` header only; they are not JWT bearer tokens.

On macOS/Linux:

```bash
SUPABASE_URL="https://tsimjqbfnwtnexvuzcqf.supabase.co" \
SUPABASE_SECRET_KEY="YOUR_SB_SECRET_KEY" \
python scripts/import_academic_content.py
```

The importer uses the elevated secret key only in the local process. Never add that key to GitHub Secrets under a `VITE_` name or expose it to browser code.

### 4. Deploy Supabase Edge Functions

From the repository root, after linking the project:

```bash
supabase functions deploy username-login --no-verify-jwt
supabase functions deploy get-practice-bundle
supabase functions deploy submit-practice
supabase functions deploy start-exam
supabase functions deploy submit-exam
supabase functions deploy get-exam-results
supabase functions deploy manage-exam-options
supabase functions deploy delete-account
supabase functions deploy admin-user-management
```

The Edge Functions use Supabase's server-side environment variables, including the service-role key. The service-role key must never be copied into the frontend.

### 5. Configure Supabase Authentication URLs

In Supabase Authentication URL configuration, set:

- **Site URL:** `https://iheanacho-prog.github.io/AESAStudy/`
- **Additional redirect URL:** `https://iheanacho-prog.github.io/AESAStudy/**`
- For local testing, also allow `http://localhost:3000/**`.

Enable email/password authentication. Decide whether email confirmation is required and configure an appropriate SMTP provider before broad public registration.

### 6. Bootstrap the first administrator

1. Register the first account through AESAStudy and complete any required email confirmation.
2. Open Supabase SQL Editor.
3. Promote that account using its chosen username:

```sql
update public.profiles
set role = 'admin'
where lower(username) = lower('YOUR_USERNAME');
```

Do not make the administrator role self-registerable in the public sign-up form. The database role-protection trigger prevents ordinary authenticated users from changing their own role.

Instructor registrations create instructor-role requests. An administrator must approve/promote them before instructor functions are available.

### 7. Configure GitHub Pages deployment

1. Create or use the repository `iheanacho-prog/AESAStudy`.
2. Upload the contents of this project to the repository root (so `.github/`, `app/`, `supabase/`, `source-data/` and `scripts/` are at the repository root).
3. In repository **Settings → Secrets and variables → Actions**, add:
   - `VITE_SUPABASE_URL` — `https://tsimjqbfnwtnexvuzcqf.supabase.co`.
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — the public key beginning `sb_publishable_` that was supplied for this project.

   You may add these under **Settings → Secrets and variables → Actions → Variables**. The publishable key is designed for browser use; an Actions secret also works. Do not create a `VITE_SUPABASE_SERVICE_ROLE_KEY` variable.
4. In repository **Settings → Pages**, select **GitHub Actions** as the deployment source.
5. Push to the `main` branch or run the `Deploy AESAStudy to GitHub Pages` workflow manually.

The deployment workflow builds `app/` and publishes `app/dist`. The expected website URL is `https://iheanacho-prog.github.io/AESAStudy/`.

The frontend may use the public Supabase anon/publishable key. That key is not a secret; security depends on correct Row Level Security and Edge Function checks. Never expose a Supabase service-role key.

## Local frontend development

Copy `app/.env.example` to `app/.env.local`, then add the public Supabase project URL and publishable key. The client supports `VITE_SUPABASE_PUBLISHABLE_KEY` (preferred) and the older `VITE_SUPABASE_ANON_KEY` name for compatibility. From `app/`:

```bash
npm install
npm run dev
```

Vite serves the local app on port 3000. The source package retains an existing `package-lock.json`; because Supabase was added to `package.json` during this migration, run `npm install` to reconcile/regenerate the lockfile before using `npm ci` in another build environment.

## Offline behaviour and security boundaries

- Course/level/departments, enrolled-course lists, course topics, topic content, lecture notes, selected PDFs/media blobs and practice-question bundles are cached locally after they have been viewed/downloaded online.
- Topic-completion marks and practice attempts can be queued locally and synchronised after connectivity returns.
- The practice question bundle includes its answer indicators so offline practice can be graded on-device. Treat this as self-assessment material, not as a secure examination bank.
- Formal exams require an internet connection. The server creates the attempt, records the expiry timestamp, validates submitted question/option IDs and grades using private answer-key tables.
- The discussion forum, live updates, account creation, profile updates, instructor management and formal exam submission require connectivity.
- Offline data is stored per browser/device. Supabase is the shared source of truth once devices reconnect; local progress is not automatically available on a second device until synchronised.
- Browser storage can be cleared by the user or operating system. Users should reconnect periodically to synchronise queued activity.

## Android TWA packaging (after the PWA is live)

This is a later packaging step; the web app must first deploy and pass browser/PWA testing.

1. Install Bubblewrap and initialise it from the deployed manifest:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://iheanacho-prog.github.io/AESAStudy/manifest.json
bubblewrap build
```

2. Choose a unique Android application ID, for example `com.iheanacho.aesastudy`, and protect the signing key/passwords.
3. Obtain the SHA-256 fingerprint of the signing certificate used for the APK.
4. Add an AESAStudy entry to the **existing shared** Digital Asset Links file at:

   `https://iheanacho-prog.github.io/.well-known/assetlinks.json`

   Preserve the existing Literator entry. Add a separate item containing AESAStudy's package ID and signing fingerprint. Do not replace the Literator association.
5. Verify the hosted `assetlinks.json` is publicly reachable, then rebuild and test the signed APK.

Because Literator and AESAStudy share the `iheanacho-prog.github.io` origin, their Android associations belong in the shared root `assetlinks.json`. The AESAStudy package name and certificate fingerprint must be taken from the actual final Android signing setup; placeholder values must not be published.

## Validation status

- The TypeScript/TSX files in the frontend and Edge Functions passed a syntax/transpile parse check.
- A full Vite build and dependency type-check have **not** been completed in this environment because project dependencies were not installed successfully. Run `npm install` and `npm run build` after creating the Supabase project and configuring the public environment values.
- Database migration, Edge Function deployment, end-to-end authentication, RLS behaviour, offline sync and Android packaging still require testing against a real Supabase project and the deployed GitHub Pages site.

This is a migration-ready project package, not a claim that the live website/backend have already been deployed.
