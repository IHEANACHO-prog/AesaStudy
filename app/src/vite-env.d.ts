/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly BASE_URL: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Backward-compatible variable name for older anon keys. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta { readonly env: ImportMetaEnv; }
