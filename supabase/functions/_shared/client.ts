import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.120.1';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function handleOptions(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  return null;
}

export function createClients(req: Request): { userClient: SupabaseClient; admin: SupabaseClient } {
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authorization = req.headers.get('Authorization') ?? '';
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  return { userClient, admin };
}

export async function requireUser(userClient: SupabaseClient): Promise<User> {
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) throw new Error('Authentication required. Please sign in again.');
  return data.user;
}

export async function requireRole(admin: SupabaseClient, userId: string, allowed: string[]) {
  const { data: profile, error } = await admin.from('profiles').select('role,legacy_id,username').eq('id', userId).single();
  if (error || !profile || !allowed.includes(profile.role)) throw new Error('You do not have permission to perform this action.');
  return profile;
}

// Every signed-in user may take any course's self-assessment. Enrolment is no longer required.
export async function canUsePractice(_admin: SupabaseClient, _userId: string, _role: string, _courseId: number): Promise<boolean> {
  return true;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected server error.';
}
