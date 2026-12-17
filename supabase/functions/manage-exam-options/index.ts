import { createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req); const user = await requireUser(userClient); const profile = await requireRole(admin, user.id, ['instructor', 'admin']);
    const body = await req.json(); const questionId = Number(body.question_id);
    const { data: question, error: qError } = await admin.from('exam_questions').select('id,exam_id,exam:exams(course_id)').eq('id', questionId).single();
    if (qError || !question) throw new Error('Question not found.');
    const courseId = Number((question.exam as any).course_id);
    if (profile.role !== 'admin') {
      const { data: inst } = await admin.from('instructor_profiles').select('id').eq('user_id', user.id).single();
      if (!inst) throw new Error('Instructor profile is unavailable.');
      const { data: assigned } = await admin.from('instructor_courses').select('course_id').eq('instructor_id', inst.id).eq('course_id', courseId).maybeSingle();
      const { data: course } = await admin.from('courses').select('instructor_id').eq('id', courseId).single();
      if (!assigned && course?.instructor_id !== inst.id) throw new Error('You are not assigned to this course.');
    }
    const action = String(body.action ?? 'list');
    if (action === 'list') {
      const { data: options, error } = await admin.from('exam_options').select('*').eq('question_id', questionId).order('sort_order'); if (error) throw error;
      const { data: keys, error: keyError } = await admin.from('exam_answer_keys').select('option_id').eq('question_id', questionId); if (keyError) throw keyError;
      const correct = new Set((keys ?? []).map((k) => Number(k.option_id)));
      return jsonResponse({ options: (options ?? []).map((o) => ({ id: Number(o.id), question: questionId, option_value: o.option_text, is_answer: correct.has(Number(o.id)) })) });
    }
    if (action === 'create') {
      const { data: option, error } = await admin.from('exam_options').insert({ question_id: questionId, option_text: String(body.option_value ?? ''), sort_order: Date.now() % 2_000_000_000 }).select('*').single(); if (error) throw error;
      if (body.is_answer) { await admin.from('exam_answer_keys').delete().eq('question_id', questionId); const { error: keyError } = await admin.from('exam_answer_keys').insert({ question_id: questionId, option_id: option.id }); if (keyError) throw keyError; }
      return jsonResponse({ option: { id: option.id, question: questionId, option_value: option.option_text, is_answer: Boolean(body.is_answer) } });
    }
    const optionId = Number(body.option_id);
    if (action === 'update') {
      const patch: Record<string, unknown> = {}; if (body.option_value != null) patch.option_text = String(body.option_value);
      const { data: option, error } = await admin.from('exam_options').update(patch).eq('id', optionId).eq('question_id', questionId).select('*').single(); if (error) throw error;
      if (body.is_answer === true) { await admin.from('exam_answer_keys').delete().eq('question_id', questionId); const { error: keyError } = await admin.from('exam_answer_keys').insert({ question_id: questionId, option_id: optionId }); if (keyError) throw keyError; }
      else if (body.is_answer === false) { const { error: keyError } = await admin.from('exam_answer_keys').delete().eq('question_id', questionId).eq('option_id', optionId); if (keyError) throw keyError; }
      const { data: key } = await admin.from('exam_answer_keys').select('option_id').eq('option_id', optionId).maybeSingle();
      return jsonResponse({ option: { id: option.id, question: questionId, option_value: option.option_text, is_answer: Boolean(key) } });
    }
    if (action === 'delete') {
      const { error: keyError } = await admin.from('exam_answer_keys').delete().eq('option_id', optionId); if (keyError) throw keyError;
      const { error } = await admin.from('exam_options').delete().eq('id', optionId).eq('question_id', questionId); if (error) throw error;
      return jsonResponse({ success: true });
    }
    return jsonResponse({ error: 'Unsupported action.' }, 400);
  } catch (error) { return jsonResponse({ error: errorMessage(error) }, 400); }
});
