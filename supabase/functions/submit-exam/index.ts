import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';

// Short answers are compared in the same way the database stores them:
// capitals, punctuation and extra spaces are ignored, so "Lagos", "lagos" and " Lagos " match.
function normalise(text: string): string {
  return text.toLowerCase().replace(/[\p{P}\p{S}]/gu, '').replace(/\s+/g, ' ').trim();
}

// Marks an assessment on the server. Multiple choice and true/false are marked automatically,
// as are short answers. Paragraph and essay answers are saved for the creator to score by hand,
// and the attempt is flagged as pending until they do.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);

    const body = await req.json();
    const courseId = Number(body.course_id);
    const examId = Number(body.exam_id);
    const submitted: Array<{ question: number; option?: number; text?: string }> =
      Array.isArray(body.answers) ? body.answers : [];

    const { data: attempt, error: attemptError } = await admin
      .from('exam_attempts')
      .select('*, exam:exams!inner(course_id)')
      .eq('student_id', user.id)
      .eq('exam_id', examId)
      .eq('exam.course_id', courseId)
      .eq('is_submitted', false)
      .maybeSingle();
    if (attemptError) throw attemptError;
    if (!attempt) throw new Error('No open attempt was found. Start the assessment again.');
    if (Date.now() > new Date(attempt.expires_at).getTime() + 60_000) {
      throw new Error('The time has expired. Your answers were not accepted.');
    }

    const { data: questions, error: qError } = await admin
      .from('exam_questions')
      .select('id,mark,question_type')
      .eq('exam_id', examId)
      .order('sort_order');
    if (qError) throw qError;
    const qList = questions ?? [];
    if (!qList.length) throw new Error('This assessment has no questions.');
    const qIds = qList.map((q) => Number(q.id));

    const [{ data: options, error: oError }, { data: keys, error: kError }, { data: accepted, error: aError }] =
      await Promise.all([
        admin.from('exam_options').select('id,question_id').in('question_id', qIds),
        admin.from('exam_answer_keys').select('option_id,question_id').in('question_id', qIds),
        admin.from('exam_accepted_answers').select('question_id,normalized_text').in('question_id', qIds),
      ]);
    if (oError) throw oError;
    if (kError) throw kError;
    if (aError) throw aError;

    const validOptions = new Map<number, Set<number>>();
    for (const o of options ?? []) {
      const set = validOptions.get(Number(o.question_id)) ?? new Set<number>();
      set.add(Number(o.id));
      validOptions.set(Number(o.question_id), set);
    }
    const keyByQuestion = new Map((keys ?? []).map((k) => [Number(k.question_id), Number(k.option_id)]));
    const acceptedByQuestion = new Map<number, Set<string>>();
    for (const a of accepted ?? []) {
      const set = acceptedByQuestion.get(Number(a.question_id)) ?? new Set<string>();
      set.add(String(a.normalized_text));
      acceptedByQuestion.set(Number(a.question_id), set);
    }
    const givenByQuestion = new Map<number, { question: number; option?: number; text?: string }>();
    for (const answer of submitted) givenByQuestion.set(Number(answer.question), answer);

    const rows = qList.map((q) => {
      const qid = Number(q.id);
      const mark = Number(q.mark ?? 1);
      const given = givenByQuestion.get(qid);
      const type = String(q.question_type);
      const base = {
        attempt_id: attempt.id,
        question_id: qid,
        selected_option_id: null as number | null,
        answer_text: null as string | null,
        is_correct: false,
        score: 0,
        is_graded: true,
      };

      if (type === 'mcq' || type === 'true_false') {
        const option = given ? Number(given.option) : NaN;
        const selected = validOptions.get(qid)?.has(option) ? option : null;
        const correct = selected != null && selected === keyByQuestion.get(qid);
        return { ...base, selected_option_id: selected, is_correct: Boolean(correct), score: correct ? mark : 0 };
      }

      if (type === 'short_answer') {
        const text = typeof given?.text === 'string' ? given.text.trim() : '';
        const correct = text !== '' && (acceptedByQuestion.get(qid)?.has(normalise(text)) ?? false);
        return { ...base, answer_text: text || null, is_correct: correct, score: correct ? mark : 0 };
      }

      // Paragraph, essay and theory answers are scored by the creator.
      const text = typeof given?.text === 'string' ? given.text.trim() : '';
      return { ...base, answer_text: text || null, is_graded: false, score: 0 };
    });

    if (rows.length) {
      const { error } = await admin.from('exam_answers').upsert(rows, { onConflict: 'attempt_id,question_id' });
      if (error) throw error;
    }

    const score = rows.reduce((sum, r) => sum + Number(r.score), 0);
    const hasPending = rows.some((r) => !r.is_graded);

    const { error: updateError } = await admin
      .from('exam_attempts')
      .update({ score, has_pending: hasPending, submitted_at: new Date().toISOString(), is_submitted: true })
      .eq('id', attempt.id);
    if (updateError) throw updateError;

    return jsonResponse({
      message: 'Assessment submitted.',
      score,
      has_pending: hasPending,
    });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
