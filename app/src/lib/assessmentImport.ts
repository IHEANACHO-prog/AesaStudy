// Reads assessment questions from CSV, XLSX or DOCX files.
// Every reader returns the same draft shape, which the builder shows for checking before publishing.

import * as XLSX from 'xlsx';
import mammoth from 'mammoth';

export type QuestionType = 'mcq' | 'true_false' | 'short_answer' | 'paragraph' | 'essay';

export type OptionDraft = { text: string; correct: boolean };

export type QuestionDraft = {
  id: string;
  type: QuestionType;
  text: string;
  mark: number;
  options: OptionDraft[];   // mcq: up to four (A to D); true_false: True and False
  accepted: string[];       // short_answer: accepted answers
};

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: 'mcq', label: 'Multiple choice (A to D)' },
  { value: 'true_false', label: 'True / false' },
  { value: 'short_answer', label: 'Short answer' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'essay', label: 'Essay' },
];

export const newId = () => Math.random().toString(36).slice(2, 10);

export const emptyDraft = (type: QuestionType = 'mcq'): QuestionDraft => ({
  id: newId(),
  type,
  text: '',
  mark: 1,
  options: type === 'true_false'
    ? [{ text: 'True', correct: true }, { text: 'False', correct: false }]
    : [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: false }, { text: '', correct: false }],
  accepted: [],
});

const LETTERS = ['A', 'B', 'C', 'D'];

// Accepts names such as "MCQ", "Multiple choice", "True/False", "Short answer", "Essay".
const normaliseType = (value: string): QuestionType | null => {
  const key = value.toLowerCase().replace(/[^a-z]/g, '');
  if (key === 'mcq' || key === 'multiplechoice') return 'mcq';
  if (key === 'truefalse' || key === 'tf') return 'true_false';
  if (key === 'shortanswer' || key === 'short') return 'short_answer';
  if (key === 'paragraph') return 'paragraph';
  if (key === 'essay' || key === 'theory') return 'essay';
  return null;
};

const toMark = (value: unknown): number => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 1;
};

// ── CSV and XLSX ────────────────────────────────────────────────────────────
// Columns (header row required): type, question, mark, option_a, option_b, option_c, option_d, answer, accepted_answers
// answer: a letter (A to D) for multiple choice and true/false.
// accepted_answers: for short answers, separated by |  (for example: Lagos|Lagos State)
export async function parseSpreadsheet(file: File): Promise<QuestionDraft[]> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  return rows.map((raw) => {
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      row[key.toString().trim().toLowerCase().replace(/\s+/g, '_')] = String(value ?? '').trim();
    }
    const type = normaliseType(row.type ?? '') ?? (row.option_a ? 'mcq' : row.accepted_answers ? 'short_answer' : 'essay');
    const draft = emptyDraft(type);
    draft.text = row.question ?? '';
    draft.mark = toMark(row.mark);

    if (type === 'mcq' || type === 'true_false') {
      const answerIndex = LETTERS.indexOf((row.answer ?? '').toUpperCase());
      const texts = type === 'true_false'
        ? ['True', 'False']
        : [row.option_a ?? '', row.option_b ?? '', row.option_c ?? '', row.option_d ?? ''];
      draft.options = texts.map((text, i) => ({ text, correct: i === answerIndex }));
    }
    if (type === 'short_answer') {
      draft.accepted = (row.accepted_answers ?? '').split('|').map((s) => s.trim()).filter(Boolean);
    }
    return draft;
  }).filter((d) => d.text !== '');
}

// ── DOCX ────────────────────────────────────────────────────────────────────
// Each question starts with a number, for example "1. What is 2 + 2?"
// Options follow on their own lines, labelled A. B. C. D.
// Optional lines:  Answer: B   (for multiple choice and true/false; use True or False for true/false)
//                  Accepted: Lagos | Lagos State   (for short answers)
//                  Type: essay   (or mcq, true_false, short_answer, paragraph)
//                  Marks: 2
export async function parseDocx(file: File): Promise<QuestionDraft[]> {
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return parseDocxText(result.value);
}

export function parseDocxText(text: string): QuestionDraft[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const drafts: QuestionDraft[] = [];
  let current: (QuestionDraft & { answerLetter?: string; explicitType?: QuestionType }) | null = null;

  const finish = () => {
    if (!current) return;
    const q = current;
    const hasOptions = q.options.some((o) => o.text !== '');
    if (q.explicitType) q.type = q.explicitType;
    else if (hasOptions) q.type = 'mcq';
    else if (q.accepted.length) q.type = 'short_answer';
    else q.type = 'essay';

    if (q.type === 'mcq' || q.type === 'true_false') {
      if (q.type === 'true_false') {
        const tf = ['True', 'False'];
        q.options = tf.map((t) => ({ text: t, correct: (q.answerLetter ?? '').toLowerCase() === t.toLowerCase() || (q.answerLetter ?? '').toUpperCase() === (t === 'True' ? 'A' : 'B') }));
      } else {
        const index = LETTERS.indexOf((q.answerLetter ?? '').toUpperCase());
        q.options = q.options.map((o, i) => ({ text: o.text, correct: i === index }));
      }
    }
    delete (q as any).answerLetter;
    delete (q as any).explicitType;
    drafts.push(q);
    current = null;
  };

  for (const line of lines) {
    const question = line.match(/^(\d+)[.)]\s+(.*)$/);
    const option = line.match(/^([A-Da-d])[.)]\s+(.*)$/);
    const answer = line.match(/^answer\s*:\s*(.*)$/i);
    const accepted = line.match(/^accepted\s*:\s*(.*)$/i);
    const type = line.match(/^type\s*:\s*(.*)$/i);
    const marks = line.match(/^marks?\s*:\s*(\d+)$/i);

    if (question) {
      finish();
      current = { ...emptyDraft('mcq'), options: [], text: question[2] };
      continue;
    }
    if (!current) continue;

    if (option) {
      current.options.push({ text: option[2], correct: false });
    } else if (answer) {
      current.answerLetter = answer[1].trim();
    } else if (accepted) {
      current.accepted = accepted[1].split('|').map((s) => s.trim()).filter(Boolean);
    } else if (type) {
      const t = normaliseType(type[1]);
      if (t) current.explicitType = t;
    } else if (marks) {
      current.mark = toMark(marks[1]);
    } else if (current.options.length === 0) {
      current.text = `${current.text} ${line}`.trim();
    }
  }
  finish();
  return drafts.filter((d) => d.text !== '');
}

// ── Checks shown to the creator ─────────────────────────────────────────────
export function problemsWith(d: QuestionDraft): string[] {
  const problems: string[] = [];
  if (!d.text.trim()) problems.push('Question text is empty.');
  if (!Number.isInteger(d.mark) || d.mark < 1 || d.mark > 100) problems.push('Marks must be a whole number from 1 to 100.');

  if (d.type === 'mcq' || d.type === 'true_false') {
    const filled = d.options.filter((o) => o.text.trim() !== '');
    if (filled.length < 2) problems.push('Add at least two options.');
    if (!d.options.some((o) => o.correct && o.text.trim() !== '')) problems.push('Mark one correct option.');
    if (d.options.filter((o) => o.correct).length > 1) problems.push('Only one option can be correct.');
  }
  if (d.type === 'short_answer') {
    const accepted = d.accepted.filter((a) => a.trim() !== '');
    if (accepted.length === 0) problems.push('Add at least one accepted answer.');
  }
  return problems;
}
