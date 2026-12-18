import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';

// Lets the creator of an assessment (or an admin) manage the options and the correct answer
// for its multiple choice and true/false questions. Answer keys are only ever read here, on the server.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);

    const { data: profile, error: profileError } = await admin
      .from('profiles').select('role').eq('id', user.id).single();
    if (profileError || !profile) throw new Error('Profile not found.');

    const body = await req.json();
    const questionId = Number(body.question_id);

    const { data: question, error: qError } = await admin
      .from('exam_questions').select('id,exam_id').eq('id', questionId).single();
    if (qError || !question) throw new Error('Question not found.');

    const { data: exam, error: examError } = await admin
      .from('exams').select('owner_id').eq('id', question.exam_id).single();
    if (examError || !exam) throw new Error('Assessment not found.');
    if (profile.role !== 'admin' && exam.owner_id !== user.id) {
      throw new Error('Only the creator of this assessment can change its questions.');
    }

    const action = String(body.action ?? 'list');

    if (action === 'list') {
      const { data: options, error } = await admin
        .from('exam_options').select('*').eq('question_id', questionId).order('sort_order');
      if (error) throw error;
      const { data: keys, error: keyError } = await admin
        .from('exam_answer_keys').select('option_id').eq('question_id', questionId);
      if (keyError) throw keyError;
      const correct = new Set((keys ?? []).map((k) => Number(k.option_id)));
      return jsonResponse({
        options: (options ?? []).map((o) => ({
          id: Number(o.id), question: questionId, option_value: o.option_text, is_answer: correct.has(Number(o.id)),
        })),
      });
    }

    if (action === 'create') {
      const { data: option, error } = await admin
        .from('exam_options')
        .insert({ question_id: questionId, option_text: String(body.option_value ?? ''), sort_order: Date.now() % 2_000_000_000 })
        .select('*').single();
      if (error) throw error;
      if (body.is_answer) {
        await admin.from('exam_answer_keys').delete().eq('question_id', questionId);
        const { error: keyError } = await admin.from('exam_answer_keys').insert({ question_id: questionId, option_id: option.id });
        if (keyError) throw keyError;
      }
      return jsonResponse({ option: { id: option.id, question: questionId, option_value: option.option_text, is_answer: Boolean(body.is_answer) } });
    }

    const optionId = Number(body.option_id);

    if (action === 'update') {
      const patch: Record<string, unknown> = {};
      if (body.option_value != null) patch.option_text = String(body.option_value);
      const { data: option, error } = await admin
        .from('exam_options').update(patch).eq('id', optionId).eq('question_id', questionId).select('*').single();
      if (error) throw error;
      if (body.is_answer === true) {
        await admin.from('exam_answer_keys').delete().eq('question_id', questionId);
        const { error: keyError } = await admin.from('exam_answer_keys').insert({ question_id: questionId, option_id: optionId });
        if (keyError) throw keyError;
      } else if (body.is_answer === false) {
        const { error: keyError } = await admin.from('exam_answer_keys').delete().eq('question_id', questionId).eq('option_id', optionId);
        if (keyError) throw keyError;
      }
      const { data: key } = await admin.from('exam_answer_keys').select('option_id').eq('option_id', optionId).maybeSingle();
      return jsonResponse({ option: { id: option.id, question: questionId, option_value: option.option_text, is_answer: Boolean(key) } });
    }

    if (action === 'delete') {
      const { error: keyError } = await admin.from('exam_answer_keys').delete().eq('option_id', optionId);
      if (keyError) throw keyError;
      const { error } = await admin.from('exam_options').delete().eq('id', optionId).eq('question_id', questionId);
      if (error) throw error;
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400);
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
