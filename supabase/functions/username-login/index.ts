import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.1';
import { createClients, errorMessage, handleOptions, jsonResponse } from '../_shared/client.ts';

Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { admin } = createClients(req);
    const body = await req.json();
    const identifier = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    if (!identifier || !password) return jsonResponse({ error: 'Enter your username/email and password.' }, 400);

    // Email remains server-side: the browser receives only the resulting Auth session.
    const query = admin.from('profiles').select('email').limit(1);
    const { data: profile, error } = identifier.includes('@')
      ? await query.ilike('email', identifier).maybeSingle()
      : await query.ilike('username', identifier).maybeSingle();
    if (error || !profile?.email) return jsonResponse({ error: 'Invalid username/email or password.' }, 401);

    const authClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error: authError } = await authClient.auth.signInWithPassword({ email: profile.email, password });
    if (authError || !data.session) return jsonResponse({ error: 'Invalid username/email or password.' }, 401);
    return jsonResponse({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
