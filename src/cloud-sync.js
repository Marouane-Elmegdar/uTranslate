import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://lomxzfkowdvaqeldxcgo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_VUOnf3mPIWbhlbO6VUvhcw_rsoSBVvn";

const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: "utranslate-supabase-auth-v1",
  },
  global: {
    headers: { "X-Client-Info": "utranslate-review-v39" },
  },
});

window.UTranslateCloud = Object.freeze({
  client,
  url: SUPABASE_URL,
});
