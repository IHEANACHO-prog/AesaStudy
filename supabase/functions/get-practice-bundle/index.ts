import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient);
    await requireRole(admin, user.id, ['student', 'instructor', 'admin']);
    const { course_id } = await req.json(); const courseId = Number(course_id);
    const { data: questions, error: qError } = await admin.from('practice_questions').select('id,course_id,question_text,question_type,sort_order').eq('course_id', courseId).order('sort_order');
    if (qError) throw qError;
    const list = questions ?? []; const ids = list.map((q) => q.id);
    if (!ids.length) return jsonResponse({ questions: [] });
    const [{ data: options, error: oError }, { data: keys, error: kError }] = await Promise.all([
      admin.from('practice_options').select('id,question_id,option_text,sort_order').in('question_id', ids).order('sort_order'),
      admin.from('practice_answer_keys').select('option_id,question_id').in('question_id', ids),
    ]);
    if (oError) throw oError; if (kError) throw kError;
    const keySet = new Set((keys ?? []).map((k) => Number(k.option_id)));
    const questionOptions = new Map<number, any[]>();
    for (const option of options ?? []) {
      const rows = questionOptions.get(Number(option.question_id)) ?? [];
      rows.push({ id: Number(option.id), option_text: option.option_text, is_correct: keySet.has(Number(option.id)) });
      questionOptions.set(Number(option.question_id), rows);
    }
    return jsonResponse({ questions: list.map((q) => ({ id: Number(q.id), course: Number(q.course_id), question_text: q.question_text, question_type: q.question_type, order: Number(q.sort_order), options: questionOptions.get(Number(q.id)) ?? [] })) });
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
