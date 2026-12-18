import { canUsePractice, createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';

// Marks a self-assessment submission on the server. Correct answers are read
// here only, using the service role, and are never sent back to the browser.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);
    const profile = await requireRole(admin, user.id, ['student', 'instructor', 'admin']);

    const body = await req.json();
    const courseId = Number(body.course_id);
    const answers = (body.answers ?? {}) as Record<string, number>;

    if (!Number.isInteger(courseId) || courseId <= 0) {
      return jsonResponse({ error: 'A valid course is required.' }, 400);
    }

    if (!(await canUsePractice(admin, user.id, profile.role, courseId))) {
      return jsonResponse({ error: 'You must enrol in this course to take its self-assessment.' }, 403);
    }

    const [{ data: questions, error: qError }, { data: course, error: cError }] = await Promise.all([
      admin.from('practice_questions').select('id,question_text,question_type').eq('course_id', courseId).order('sort_order'),
      admin.from('courses').select('id').eq('id', courseId).maybeSingle(),
    ]);
    if (qError) throw qError;
    if (cError) throw cError;
    if (!course) return jsonResponse({ error: 'Course not found.' }, 404);

    const qs = questions ?? [];
    if (!qs.length) return jsonResponse({ error: 'No practice questions are available for this course.' }, 404);

    const qIds = qs.map((q) => q.id);
    const [{ data: options, error: oError }, { data: keys, error: kError }] = await Promise.all([
      admin.from('practice_options').select('id,question_id,option_text').in('question_id', qIds),
      admin.from('practice_answer_keys').select('option_id,question_id').in('question_id', qIds),
    ]);
    if (oError) throw oError;
    if (kError) throw kError;

    const optionById = new Map((options ?? []).map((o) => [Number(o.id), o]));
    const keyByQuestion = new Map((keys ?? []).map((k) => [Number(k.question_id), Number(k.option_id)]));

    let score = 0;
    const results = qs.map((q) => {
      const selectedId = Number(answers[String(q.id)] ?? 0);
      const correctId = keyByQuestion.get(Number(q.id));
      const selected = optionById.get(selectedId);
      const correct = correctId == null ? undefined : optionById.get(correctId);
      const valid = selected?.question_id === q.id;
      const isCorrect = valid && selectedId === correctId;
      if (isCorrect) score += 1;
      return {
        question: q.question_text,
        selected_option: valid ? selected.option_text : 'Not answered',
        correct_answer: correct?.option_text ?? 'Answer key unavailable',
        is_correct: Boolean(isCorrect),
      };
    });

    const total = qs.length;
    const percentage = total ? Math.round((score / total) * 10000) / 100 : 0;

    const { error: saveError } = await admin
      .from('self_assessment_attempts')
      .insert({ student_id: user.id, course_id: courseId, score, total });
    if (saveError) throw saveError;

    return jsonResponse({ score, total, percentage, results });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
