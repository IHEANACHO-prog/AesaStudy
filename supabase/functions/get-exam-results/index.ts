import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';

// Returns the submitted attempts for an assessment to its creator (or an admin): each taker's name,
// score and every answer, with the correct answer for automatically marked questions.
// Takers never receive this. They see only their own score, read directly from the database.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);

    const body = await req.json();
    const examId = Number(body.exam_id);
    if (!Number.isInteger(examId) || examId <= 0) throw new Error('A valid assessment is required.');

    const { data: profile, error: profileError } = await admin
      .from('profiles').select('role').eq('id', user.id).single();
    if (profileError || !profile) throw new Error('Profile not found.');

    const { data: exam, error: examError } = await admin
      .from('exams').select('id,owner_id,title,total_marks').eq('id', examId).maybeSingle();
    if (examError) throw examError;
    if (!exam) throw new Error('Assessment not found.');
    if (profile.role !== 'admin' && exam.owner_id !== user.id) {
      throw new Error('Only the creator of this assessment can view its takers.');
    }

    const { data: questions, error: qError } = await admin
      .from('exam_questions')
      .select('id,question_text,question_type,mark,sort_order')
      .eq('exam_id', examId)
      .order('sort_order');
    if (qError) throw qError;
    const qList = questions ?? [];
    const qIds = qList.map((q) => Number(q.id));

    const { data: attempts, error: attemptError } = await admin
      .from('exam_attempts')
      .select('id,student_id,score,has_pending,submitted_at')
      .eq('exam_id', examId)
      .eq('is_submitted', true)
      .order('submitted_at', { ascending: false });
    if (attemptError) throw attemptError;
    const attemptList = attempts ?? [];
    const attemptIds = attemptList.map((a) => Number(a.id));
    const studentIds = [...new Set(attemptList.map((a) => String(a.student_id)))];

    const none = Promise.resolve({ data: [] as any[], error: null });
    const [optionRes, keyRes, acceptedRes, answerRes, profileRes] = await Promise.all([
      qIds.length ? admin.from('exam_options').select('id,question_id,option_text').in('question_id', qIds) : none,
      qIds.length ? admin.from('exam_answer_keys').select('option_id,question_id').in('question_id', qIds) : none,
      qIds.length ? admin.from('exam_accepted_answers').select('question_id,answer_text').in('question_id', qIds) : none,
      attemptIds.length
        ? admin.from('exam_answers')
            .select('id,attempt_id,question_id,selected_option_id,answer_text,score,is_graded,is_correct')
            .in('attempt_id', attemptIds)
        : none,
      studentIds.length ? admin.from('profiles').select('id,first_name,last_name,username').in('id', studentIds) : none,
    ]);
    for (const r of [optionRes, keyRes, acceptedRes, answerRes, profileRes]) {
      if (r.error) throw r.error;
    }

    const optionText = new Map<number, string>((optionRes.data ?? []).map((o: any) => [Number(o.id), o.option_text]));
    const keyByQuestion = new Map<number, number>((keyRes.data ?? []).map((k: any) => [Number(k.question_id), Number(k.option_id)]));
    const acceptedByQuestion = new Map<number, string[]>();
    for (const a of acceptedRes.data ?? []) {
      const list = acceptedByQuestion.get(Number(a.question_id)) ?? [];
      list.push(String(a.answer_text));
      acceptedByQuestion.set(Number(a.question_id), list);
    }
    const answerByKey = new Map<string, any>(
      (answerRes.data ?? []).map((a: any) => [`${Number(a.attempt_id)}:${Number(a.question_id)}`, a]),
    );
    const nameById = new Map<string, string>(
      (profileRes.data ?? []).map((p: any) => [
        String(p.id),
        `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || p.username || 'Participant',
      ]),
    );

    const takers = attemptList.map((a) => ({
      attempt_id: Number(a.id),
      student_name: nameById.get(String(a.student_id)) ?? 'Participant',
      score: Number(a.score),
      has_pending: Boolean(a.has_pending),
      submitted_at: a.submitted_at,
      answers: qList.map((q) => {
        const qid = Number(q.id);
        const ans = answerByKey.get(`${Number(a.id)}:${qid}`);
        const correctOptionId = keyByQuestion.get(qid);
        return {
          answer_id: ans ? Number(ans.id) : null,
          question_id: qid,
          question_text: q.question_text,
          question_type: String(q.question_type),
          mark: Number(q.mark),
          answer_text: ans?.answer_text ?? null,
          selected_option: ans?.selected_option_id ? (optionText.get(Number(ans.selected_option_id)) ?? null) : null,
          correct_answer: correctOptionId != null ? (optionText.get(correctOptionId) ?? null) : null,
          accepted_answers: acceptedByQuestion.get(qid) ?? [],
          score: ans ? Number(ans.score) : 0,
          is_graded: ans ? Boolean(ans.is_graded) : true,
          is_correct: Boolean(ans?.is_correct),
        };
      }),
    }));

    return jsonResponse({ title: exam.title, total_marks: Number(exam.total_marks), takers });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
