import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient); await requireRole(admin, user.id, ['student']);
    const { course_id, exam_id } = await req.json(); const courseId = Number(course_id), examId = Number(exam_id);
    const { data: exam, error: examError } = await admin.from('exams').select('*').eq('id', examId).eq('course_id', courseId).single();
    if (examError || !exam) throw new Error('Assessment not found for this course.');
    const { data: enrolment, error: enrolError } = await admin.from('enrollments').select('id').eq('user_id', user.id).eq('course_id', courseId).maybeSingle();
    if (enrolError) throw enrolError; if (!enrolment) throw new Error('You must enrol in this course before starting its assessment.');
    const now = new Date();
    const { data: existing, error: existingError } = await admin.from('exam_attempts').select('*').eq('student_id', user.id).eq('exam_id', examId).eq('is_submitted', false).order('started_at', { ascending: false }).limit(1).maybeSingle();
    if (existingError) throw existingError;
    let attempt = existing;
    if (attempt && new Date(attempt.expires_at) <= now) {
      const { error: expireError } = await admin.from('exam_attempts').update({ is_submitted: true, submitted_at: attempt.expires_at }).eq('id', attempt.id);
      if (expireError) throw expireError;
      attempt = null;
    }
    if (!attempt) {
      const expires = new Date(now.getTime() + Number(exam.duration_mins) * 60_000);
      const { data, error } = await admin.from('exam_attempts').insert({ student_id: user.id, exam_id: examId, expires_at: expires.toISOString() }).select('*').single();
      if (error) throw error; attempt = data;
    }
    return jsonResponse({ attempt: { id: Number(attempt.id), student: 0, exam: examId, score: Number(attempt.score), start_time: attempt.started_at, end_time: attempt.expires_at, is_submitted: attempt.is_submitted } });
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
