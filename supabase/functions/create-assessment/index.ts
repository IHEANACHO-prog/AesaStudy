import { createClients, errorMessage, handleOptions, jsonResponse, requireUser } from '../_shared/client.ts';

// Saves a new assessment and its questions for the signed-in user, who becomes its owner.
// Anyone may create an assessment. Every rule is checked again here, on the server.
type OptionInput = { text: string; correct: boolean };
type QuestionInput = { type: string; text: string; mark: number; options?: OptionInput[]; accepted_answers?: string[] };
type Input = { course_id: number; title: string; duration_mins: number; questions: QuestionInput[] };

const TYPES = ['mcq', 'true_false', 'short_answer', 'paragraph', 'essay'];

function check(input: Input): string | null {
  if (!Number.isInteger(input.course_id) || input.course_id <= 0) return 'Choose a course.';
  if (typeof input.title !== 'string' || input.title.trim().length < 3 || input.title.trim().length > 120) return 'The title must be 3 to 120 characters.';
  if (!Number.isInteger(input.duration_mins) || input.duration_mins < 1 || input.duration_mins > 600) return 'The time limit must be 1 to 600 minutes.';
  if (!Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 200) return 'An assessment needs 1 to 200 questions.';

  for (const [i, q] of input.questions.entries()) {
    const n = i + 1;
    if (!TYPES.includes(q.type)) return `Question ${n} has an unknown type.`;
    if (typeof q.text !== 'string' || q.text.trim() === '' || q.text.length > 1000) return `Question ${n} needs text (up to 1000 characters).`;
    if (!Number.isInteger(q.mark) || q.mark < 1 || q.mark > 100) return `Question ${n} must be worth 1 to 100 marks.`;

    if (q.type === 'mcq' || q.type === 'true_false') {
      const options = (q.options ?? []).filter((o) => typeof o.text === 'string' && o.text.trim() !== '');
      if (options.length < 2 || options.length > 4) return `Question ${n} needs 2 to 4 options.`;
      if (options.filter((o) => o.correct).length !== 1) return `Question ${n} needs exactly one correct option.`;
    }
    if (q.type === 'short_answer') {
      const accepted = (q.accepted_answers ?? []).filter((a) => typeof a === 'string' && a.trim() !== '');
      if (accepted.length < 1 || accepted.length > 20) return `Question ${n} needs 1 to 20 accepted answers.`;
    }
  }
  return null;
}

Deno.serve(async (req) => {
  const preflight = handleOptions(req); if (preflight) return preflight;
  let examId: number | null = null;
  try {
    const { userClient, admin } = createClients(req);
    const user = await requireUser(userClient);
    const input = (await req.json()) as Input;

    const problem = check(input);
    if (problem) return jsonResponse({ error: problem }, 400);

    const { data: course, error: courseError } = await admin.from('courses').select('id').eq('id', input.course_id).maybeSingle();
    if (courseError) throw courseError;
    if (!course) return jsonResponse({ error: 'That course does not exist.' }, 404);

    const totalMarks = input.questions.reduce((sum, q) => sum + q.mark, 0);
    const { data: exam, error: examError } = await admin
      .from('exams')
      .insert({
        course_id: input.course_id,
        owner_id: user.id,
        exam_type: 'assessment',
        title: input.title.trim(),
        duration_mins: input.duration_mins,
        total_marks: totalMarks,
      })
      .select('id')
      .single();
    if (examError) throw examError;
    examId = Number(exam.id);

    for (const [i, q] of input.questions.entries()) {
      const { data: row, error: qError } = await admin
        .from('exam_questions')
        .insert({ exam_id: examId, question_text: q.text.trim(), question_type: q.type, mark: q.mark, sort_order: i + 1 })
        .select('id')
        .single();
      if (qError) throw qError;
      const questionId = Number(row.id);

      if (q.type === 'mcq' || q.type === 'true_false') {
        const options = (q.options ?? []).filter((o) => o.text.trim() !== '');
        let correctOptionId: number | null = null;
        for (const [j, option] of options.entries()) {
          const { data: opt, error: oError } = await admin
            .from('exam_options')
            .insert({ question_id: questionId, option_text: option.text.trim(), sort_order: j + 1 })
            .select('id')
            .single();
          if (oError) throw oError;
          if (option.correct) correctOptionId = Number(opt.id);
        }
        if (correctOptionId == null) throw new Error(`Question ${i + 1} has no correct option.`);
        const { error: keyError } = await admin
          .from('exam_answer_keys')
          .insert({ question_id: questionId, option_id: correctOptionId });
        if (keyError) throw keyError;
      }

      if (q.type === 'short_answer') {
        const accepted = (q.accepted_answers ?? []).map((a) => a.trim()).filter(Boolean);
        const { error: aError } = await admin
          .from('exam_accepted_answers')
          .insert(accepted.map((answer_text) => ({ question_id: questionId, answer_text })));
        if (aError) throw aError;
      }
    }

    return jsonResponse({ exam_id: examId });
  } catch (error) {
    // Remove the partly saved assessment so nothing half-finished is left behind.
    if (examId != null) {
      const { admin } = createClients(req);
      await admin.from('exams').delete().eq('id', examId);
    }
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
