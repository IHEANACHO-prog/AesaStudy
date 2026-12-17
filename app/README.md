# AESAStudy frontend

This is the existing AESAStudy React + TypeScript + Vite frontend, retained as the user-interface master for the GitHub Pages migration.

The existing pages and visual components are preserved. The frontend now uses the Supabase service adapter in `src/api/client.ts` and the client configuration in `src/lib/supabase.ts`.

For full setup, Supabase schema and Edge Function deployment, academic-content import, GitHub Pages publication, offline behaviour and Android TWA packaging, see the repository-root `README.md`.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the public Supabase project URL and publishable/anon key.
3. Run `npm install` and then `npm run dev`.

Do not put a Supabase service-role key or database password in this directory. Anything prefixed with `VITE_` is bundled into browser code and must be treated as public.
