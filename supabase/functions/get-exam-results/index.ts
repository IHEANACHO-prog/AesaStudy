import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient); await requireRole(admin, user.id, ['student', 'instructor', 'admin']);
    const { course_id, exam_id } = await req.json(); const courseId = Number(course_id), examId = Number(exam_id);
    const { data: exam, error: examError } = await admin.from('exams').select('id').eq('id', examId).eq('course_id', courseId).single();
    if (examError || !exam) throw new Error('Assessment not found.');
    const { data: attempt, error: attemptError } = await admin.from('exam_attempts').select('id').eq('student_id', user.id).eq('exam_id', examId).eq('is_submitted', true).order('submitted_at', { ascending: false }).limit(1).maybeSingle();
    if (attemptError) throw attemptError; if (!attempt) return jsonResponse({ results: [] });
    const { data: questions, error: qError } = await admin.from('exam_questions').select('id,question_text').eq('exam_id', examId).order('sort_order');
    const { data: answers, error: aError } = await admin.from('exam_answers').select('question_id,selected_option_id,is_correct').eq('attempt_id', attempt.id);
    if (qError) throw qError; if (aError) throw aError;
    const qids = (questions ?? []).map((q) => q.id);
    const [{ data: options, error: oError }, { data: keys, error: kError }] = await Promise.all([
      admin.from('exam_options').select('id,question_id,option_text').in('question_id', qids),
      admin.from('exam_answer_keys').select('option_id,question_id').in('question_id', qids),
    ]);
    if (oError) throw oError; if (kError) throw kError;
    const optMap = new Map((options ?? []).map((o) => [Number(o.id), o.option_text])); const ansMap = new Map((answers ?? []).map((a) => [Number(a.question_id), a])); const keyMap = new Map((keys ?? []).map((k) => [Number(k.question_id), Number(k.option_id)]));
    const results = (questions ?? []).map((q) => { const a = ansMap.get(Number(q.id)); const key = keyMap.get(Number(q.id)); return { question: q.question_text, selected_option: a?.selected_option_id ? optMap.get(Number(a.selected_option_id)) ?? 'Selected option' : 'Not answered', correct_answer: key ? optMap.get(key) ?? 'Answer key unavailable' : 'Answer key unavailable', is_correct: Boolean(a?.is_correct) }; });
    return jsonResponse({ results });
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
