/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_POLL_TRANSLATION_ENABLED?: string;
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_PUBLIC_APP_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
