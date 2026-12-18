import { canUsePractice, createClients, errorMessage, handleOptions, jsonResponse, requireRole, requireUser } from '../_shared/client.ts';

// Returns the self-assessment questions and their options for a course.
// Answer keys are deliberately NOT returned: the correct options are only
// checked on the server by submit-practice, so students cannot see them here.
Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);
    const profile = await requireRole(admin, user.id, ['student', 'instructor', 'admin']);

    const { course_id } = await req.json();
    const courseId = Number(course_id);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return jsonResponse({ error: 'A valid course is required.' }, 400);
    }

    if (!(await canUsePractice(admin, user.id, profile.role, courseId))) {
      return jsonResponse({ error: 'You must enrol in this course to take its self-assessment.' }, 403);
    }

    const { data: questions, error: qError } = await admin
      .from('practice_questions')
      .select('id,course_id,question_text,question_type,sort_order')
      .eq('course_id', courseId)
      .order('sort_order');
    if (qError) throw qError;

    const list = questions ?? [];
    const ids = list.map((q) => Number(q.id));
    if (!ids.length) return jsonResponse({ questions: [] });

    const { data: options, error: oError } = await admin
      .from('practice_options')
      .select('id,question_id,option_text,sort_order')
      .in('question_id', ids)
      .order('sort_order');
    if (oError) throw oError;

    const questionOptions = new Map<number, { id: number; option_text: string }[]>();
    for (const option of options ?? []) {
      const rows = questionOptions.get(Number(option.question_id)) ?? [];
      rows.push({ id: Number(option.id), option_text: option.option_text });
      questionOptions.set(Number(option.question_id), rows);
    }

    return jsonResponse({
      questions: list.map((q) => ({
        id: Number(q.id),
        course: Number(q.course_id),
        question_text: q.question_text,
        question_type: q.question_type,
        order: Number(q.sort_order),
        options: questionOptions.get(Number(q.id)) ?? [],
      })),
    });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
