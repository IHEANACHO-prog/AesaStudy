import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient); await requireRole(admin, user.id, ['student']);
    const body = await req.json(); const courseId = Number(body.course_id), examId = Number(body.exam_id); const submitted = Array.isArray(body.answers) ? body.answers : [];
    const { data: attempt, error: attemptError } = await admin.from('exam_attempts').select('*,exam:exams!inner(course_id)').eq('student_id', user.id).eq('exam_id', examId).eq('exam.course_id', courseId).eq('is_submitted', false).order('started_at', { ascending: false }).limit(1).maybeSingle();
    if (attemptError) throw attemptError; if (!attempt) throw new Error('No active examination attempt was found. Start the examination again.');
    if (Date.now() > new Date(attempt.expires_at).getTime() + 60_000) throw new Error('The examination time has expired. Your answers were not accepted.');
    const { data: questions, error: qError } = await admin.from('exam_questions').select('id,mark').eq('exam_id', examId).order('sort_order');
    if (qError) throw qError; const qList = questions ?? []; if (!qList.length) throw new Error('This examination has no questions.'); const questionIds = qList.map((q) => Number(q.id));
    const [{ data: options, error: oError }, { data: keys, error: kError }] = await Promise.all([
      admin.from('exam_options').select('id,question_id').in('question_id', questionIds),
      admin.from('exam_answer_keys').select('option_id,question_id').in('question_id', questionIds),
    ]);
    if (oError) throw oError; if (kError) throw kError;
    const validOptionByQuestion = new Map<number, Set<number>>(); (options ?? []).forEach((o) => { const set = validOptionByQuestion.get(Number(o.question_id)) ?? new Set<number>(); set.add(Number(o.id)); validOptionByQuestion.set(Number(o.question_id), set); });
    const keyByQuestion = new Map((keys ?? []).map((k) => [Number(k.question_id), Number(k.option_id)]));
    const answerByQuestion = new Map<number, number>();
    for (const answer of submitted) { const q = Number(answer.question), opt = Number(answer.option); if (validOptionByQuestion.get(q)?.has(opt)) answerByQuestion.set(q, opt); }
    let score = 0; const rows = qList.map((q) => { const selected = answerByQuestion.get(Number(q.id)); const isCorrect = selected != null && selected === keyByQuestion.get(Number(q.id)); if (isCorrect) score += Number(q.mark ?? 1); return { attempt_id: attempt.id, question_id: q.id, selected_option_id: selected ?? null, is_correct: Boolean(isCorrect) }; });
    if (rows.length) { const { error } = await admin.from('exam_answers').upsert(rows, { onConflict: 'attempt_id,question_id' }); if (error) throw error; }
    const { error: updateError } = await admin.from('exam_attempts').update({ score, submitted_at: new Date().toISOString(), is_submitted: true }).eq('id', attempt.id);
    if (updateError) throw updateError;
    const { data: earlier, error: avgError } = await admin.from('exam_attempts').select('score').eq('exam_id', examId).eq('is_submitted', true);
    if (avgError) throw avgError; const marks = (earlier ?? []).map((r) => Number(r.score));
    return jsonResponse({ message: 'Assessment submitted successfully.', score, average_score: marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : score });
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
