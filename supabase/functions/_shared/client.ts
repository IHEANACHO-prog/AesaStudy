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

// Students may use a course's self-assessment only if they are enrolled in it.
// Admins may always use it. Instructors may use it only for courses they teach.
export async function canUsePractice(admin: SupabaseClient, userId: string, role: string, courseId: number): Promise<boolean> {
  if (role === 'admin') return true;

  if (role === 'instructor') {
    const { data: instructor, error: instructorError } = await admin
      .from('instructor_profiles').select('id').eq('user_id', userId).maybeSingle();
    if (instructorError) throw instructorError;
    if (!instructor) return false;

    const { data: assigned, error: assignedError } = await admin
      .from('instructor_courses').select('course_id')
      .eq('instructor_id', instructor.id).eq('course_id', courseId).maybeSingle();
    if (assignedError) throw assignedError;
    if (assigned) return true;

    const { data: course, error: courseError } = await admin
      .from('courses').select('instructor_id').eq('id', courseId).maybeSingle();
    if (courseError) throw courseError;
    return course?.instructor_id === instructor.id;
  }

  const { data: enrolment, error: enrolError } = await admin
    .from('enrollments').select('id').eq('user_id', userId).eq('course_id', courseId).maybeSingle();
  if (enrolError) throw enrolError;
  return Boolean(enrolment);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected server error.';
}
