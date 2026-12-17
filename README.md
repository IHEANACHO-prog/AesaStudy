# AESAStudy: Adaptive Learning & Self-Assessment Platform

![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Android%20%7C%20Desktop-blue)
![Version](https://img.shields.io/badge/Version-1.0.0-green)
![License](https://img.shields.io/badge/License-Academic-orange)

> A web-based Learning Management System (LMS) for undergraduate Arts Education students at the University of Nigeria, Nsukka (UNN). It uses Supabase for authentication, data and server-side logic, and GitHub Pages for hosting.

---

## 🌐 Live App

**Web:** https://iheanacho-prog.github.io/AesaStudy/

The app is installable from the browser as a Progressive Web App (PWA) on Android and desktop.

---

## 📱 Features

- **Courses and Topics:** Browse EDA courses (EDA 105 to EDA 490) and their topics
- **Lecture Notes and Images:** Structured notes with diagrams for each topic
- **Video Resources:** Curated links that open in a new tab
- **Self-Assessment:** Practice questions with answers checked on submission
- **Timed Examinations:** Start, submit and review exams, with results stored per student
- **Student and Instructor Roles:** Separate dashboards and permissions
- **Dark and Light Mode:** Switch themes from the dashboard
- **Offline Shell:** The app loads its core screens without a connection after the first visit

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, React Router |
| Backend | Supabase (Auth, PostgreSQL, Storage, Edge Functions) |
| Authentication | Supabase Auth (username or email sign-in) |
| Hosting | GitHub Pages (frontend), Supabase (backend) |
| CI/CD | GitHub Actions |
| PWA | Web App Manifest, Service Worker |

---

## 📁 Repository Structure

```
AesaStudy/
├── .github/workflows/deploy-pages.yml   # Builds and deploys the app
├── app/                                  # React + TypeScript frontend
│   ├── src/                              # Source code
│   ├── public/                           # Icons, manifest, service worker
│   └── index.html
├── supabase/
│   ├── config.toml                       # Supabase project settings
│   ├── migrations/                       # Database schema and policies
│   └── functions/                        # Edge Functions
└── .gitignore
```

The academic source files, practice-question CSVs and answer-key data are not included in this public repository. Content is stored in Supabase. Keep the original import files in a private backup.

---

## 🚀 Getting Started

### Frontend

```bash
cd app
npm install
npm run dev
```

Copy `app/.env.example` to `app/.env.local` and set your public Supabase values:

```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

### Supabase (Edge Functions)

The Edge Functions are in `supabase/functions/`. Deploy them with the Supabase CLI after linking the project:

```bash
npx supabase link --project-ref your-project-ref
npx supabase functions deploy
```

### GitHub Pages Deployment

1. In **Settings → Pages**, set the source to **GitHub Actions**.
2. In **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Push to `main`, or run **Deploy AESAStudy to GitHub Pages** from the Actions tab.

The site URL is case-sensitive: the path is `/AesaStudy/`.

---

## 🔒 Security Notes

- The publishable key is safe in the browser. Database access is protected by Row Level Security.
- Never add a service-role or secret key to the frontend, to any `VITE_` variable, or to GitHub Pages.
- Do not commit `.env.local`, Supabase access tokens or any secret key.
- Each Edge Function checks the user's login and role on the server before acting.

---

## 📲 Installation (Android)

Download AESAStudy.apk from Releases
Enable Install from unknown sources on your Android device
Open the APK file and install

## 📲 Installation (IOS and Desktop)
Launch AESAStudy from your home screen
1. Open https://iheanacho-prog.github.io/AesaStudy/ in Chrome or Edge.
2. Open the browser menu and choose **Install app** or **Add to Home screen**.
3. Launch AESAStudy from your home screen or app list.

---

## 👨‍💻 Developer

**Chidi Iheanacho**
gloriousiheanacho@gmail.com
