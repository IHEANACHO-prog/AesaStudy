import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';

// Starts an assessment for the signed-in user. Each person gets exactly one attempt.
// If their attempt is still open, the same attempt is returned so they can carry on.
// Once it has been submitted, or its time has run out, they cannot take it again.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);

    const { course_id, exam_id } = await req.json();
    const courseId = Number(course_id);
    const examId = Number(exam_id);

    const { data: exam, error: examError } = await admin
      .from('exams')
      .select('id,duration_mins')
      .eq('id', examId)
      .eq('course_id', courseId)
      .maybeSingle();
    if (examError) throw examError;
    if (!exam) throw new Error('Assessment not found for this course.');

    const { data: existing, error: existingError } = await admin
      .from('exam_attempts')
      .select('*')
      .eq('student_id', user.id)
      .eq('exam_id', examId)
      .maybeSingle();
    if (existingError) throw existingError;

    const now = new Date();
    if (existing) {
      if (existing.is_submitted) {
        throw new Error('You have already taken this assessment. Each person may take it once.');
      }
      if (new Date(existing.expires_at) > now) {
        return jsonResponse({ attempt: toAttempt(existing, examId) });
      }
      // The time ran out before the answers were submitted, so close the attempt.
      const { error: closeError } = await admin
        .from('exam_attempts')
        .update({ is_submitted: true, submitted_at: existing.expires_at })
        .eq('id', existing.id);
      if (closeError) throw closeError;
      throw new Error('Your time ran out before you submitted this assessment, so it has been closed.');
    }

    const expires = new Date(now.getTime() + Number(exam.duration_mins) * 60_000);
    const { data: attempt, error } = await admin
      .from('exam_attempts')
      .insert({ student_id: user.id, exam_id: examId, expires_at: expires.toISOString() })
      .select('*')
      .single();
    if (error) {
      // Another request may have created the attempt first (the database allows only one).
      if (String(error.message).includes('duplicate')) {
        throw new Error('You have already taken this assessment. Each person may take it once.');
      }
      throw error;
    }
    return jsonResponse({ attempt: toAttempt(attempt, examId) });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});

function toAttempt(row: any, examId: number) {
  return {
    id: Number(row.id),
    student: 0,
    exam: examId,
    score: Number(row.score),
    start_time: row.started_at,
    end_time: row.expires_at,
    is_submitted: row.is_submitted,
  };
}
