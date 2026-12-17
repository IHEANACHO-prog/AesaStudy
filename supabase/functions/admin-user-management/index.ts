import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const actor = await requireUser(userClient); await requireRole(admin, actor.id, ['admin']);
    const body = await req.json(); const action = String(body.action ?? '');
    if (action === 'list-users') {
      const { data: users, error } = await admin.from('profiles').select('id,legacy_id,username,email,first_name,last_name,role,profile_picture_url,created_at').order('created_at', { ascending: false });
      if (error) throw error;
      return jsonResponse({ users: users ?? [] });
    }
    if (action === 'make-admin') {
      const username = String(body.username ?? '').trim();
      const { data: target, error } = await admin.from('profiles').select('id').ilike('username', username).single(); if (error || !target) throw new Error('User not found.');
      const { error: updateError } = await admin.from('profiles').update({ role: 'admin' }).eq('id', target.id); if (updateError) throw updateError;
      return jsonResponse({ success: true });
    }
    if (action === 'promote-instructor') {
      const legacyId = Number(body.legacy_user_id);
      const { data: target, error } = await admin.from('profiles').select('id,legacy_id').eq('legacy_id', legacyId).single(); if (error || !target) throw new Error('User not found.');
      const { data: request } = await admin.from('instructor_role_requests').select('*').eq('user_id', target.id).maybeSingle();
      const { data: student } = await admin.from('student_profiles').select('department_id,level_id').eq('user_id', target.id).maybeSingle();
      const staffId = request?.staff_id || `PROMOTED-${legacyId}`; const departmentId = request?.department_id ?? student?.department_id ?? null;
      const { error: roleError } = await admin.from('profiles').update({ role: 'instructor' }).eq('id', target.id); if (roleError) throw roleError;
      const { data: instructor, error: instructorError } = await admin.from('instructor_profiles').upsert({ user_id: target.id, staff_id: staffId, department_id: departmentId }, { onConflict: 'user_id' }).select('id').single(); if (instructorError) throw instructorError;
      if (request?.level_id) { const { error: levelError } = await admin.from('instructor_levels').upsert({ instructor_id: instructor.id, level_id: request.level_id }, { onConflict: 'instructor_id,level_id' }); if (levelError) throw levelError; }
      if (request) { const { error: requestError } = await admin.from('instructor_role_requests').update({ status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: actor.id }).eq('user_id', target.id); if (requestError) throw requestError; }
      return jsonResponse({ success: true });
    }
    return jsonResponse({ error: 'Unsupported administrator action.' }, 400);
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
