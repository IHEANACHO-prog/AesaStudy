// ============================================
// AESA — Assessment page (taking, pending, and the taker's own score)
// PASTE TO: src/pages/ExamPage.tsx
//
// Rules applied here:
//  - One attempt per person. The server enforces this; this page shows the outcome.
//  - Takers see only their own score (or "Pending"). No answers or correct options are shown.
//  - Multiple choice and true/false use options; short answer, paragraph and essay use text.
// ============================================

import { useEffect, useState, useRef, type FC, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { examApi, attemptApi, questionApi, assessmentResultsApi } from '@/api/client';
import type { Exam, Question } from '@/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Clock, BookOpen, Send, ChevronLeft, ChevronRight, Award, AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import TakerFeedback from '@/components/TakerFeedback';

type Phase = 'ready' | 'taking' | 'done' | 'closed' | 'review';
type ResultState = { score: number; total: number; has_pending: boolean };
type Answer = { option?: number; text?: string };

const questionTypeOf = (q: Question): string => String((q as any).questin_type ?? (q as any).question_type ?? 'mcq');
const isChoiceType = (t: string) => t === 'mcq' || t === 'true_false';
const typeName = (t: string) => ({
  mcq: 'Multiple choice', true_false: 'True / false', short_answer: 'Short answer',
  paragraph: 'Paragraph', essay: 'Essay', theory: 'Essay',
} as Record<string, string>)[t] ?? t;

const fmt = (s: number) =>
  `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

const ExamPage: FC = () => {
  const { courseId, examId } = useParams<{ courseId: string; examId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isReview = searchParams.get('review') === 'true';

  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<Exam | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [index, setIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ResultState | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submittingRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>();

  // ── Load the assessment (and, in review mode, the taker's own score) ─────
  useEffect(() => {
    if (!courseId || !examId) return;
    const cId = Number(courseId);
    const eId = Number(examId);
    (async () => {
      setLoading(true);
      try {
        const examData = await examApi.getById(cId, eId);
        setExam(examData);
        if (isReview) {
          const mine = await assessmentResultsApi.getMyResults();
          const found = mine.find((r) => r.exam_id === eId);
          if (found) setResult({ score: found.score, total: found.total, has_pending: found.has_pending });
          setPhase('review');
        }
      } catch {
        toast.error('Failed to load assessment');
        navigate(-1);
      } finally {
        setLoading(false);
      }
    })();
  }, [courseId, examId, isReview, navigate]);

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = useCallback(async () => {
    if (submittingRef.current || !courseId || !examId) return;
    submittingRef.current = true;
    setSubmitting(true);

    const payload = {
      answers: questions.flatMap((q) => {
        const a = answersRef.current[q.id];
        if (!a) return [];
        if (isChoiceType(questionTypeOf(q))) {
          return a.option != null ? [{ question: q.id, option: a.option }] : [];
        }
        return a.text?.trim() ? [{ question: q.id, text: a.text }] : [];
      }),
    };

    try {
      const res: any = await attemptApi.submitExam(Number(courseId), Number(examId), payload as any);
      setResult({
        score: Number(res.score ?? 0),
        total: Number(exam?.total_marks ?? 0),
        has_pending: Boolean(res.has_pending),
      });
      setPhase('done');
      toast.success('Assessment submitted');
    } catch (err: any) {
      toast.error(err?.message || 'Submission failed. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [courseId, examId, questions, exam]);

  submitRef.current = handleSubmit;

  // ── Start (one attempt only; the server decides) ─────────────────────────
  const handleStart = async () => {
    if (!courseId || !examId) return;
    setMessage(null);
    try {
      const attempt = await attemptApi.startExam(Number(courseId), Number(examId));
      const end = attempt.end_time ? new Date(attempt.end_time).getTime() : NaN;
      const remaining = Number.isFinite(end) ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : 0;
      if (remaining <= 0) throw new Error('Your time for this assessment has run out.');

      const qs = await questionApi.getByExam(Number(courseId), Number(examId));
      if (!qs.length) throw new Error('This assessment has no questions yet.');

      setQuestions(qs);
      setAnswers({});
      setIndex(0);
      setTimeLeft(remaining);
      setPhase('taking');
      toast.success('Assessment started. Good luck!');
    } catch (err: any) {
      const msg = err?.message || 'Could not start the assessment';
      if (msg.includes('already taken') || msg.includes('time ran out')) {
        setPhase('closed');
      }
      setMessage(msg);
      toast.error(msg);
    }
  };

  // ── Timer: submits automatically when time runs out ──────────────────────
  useEffect(() => {
    if (phase !== 'taking') return;
    const id = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) {
          clearInterval(id);
          void submitRef.current?.();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  const setChoice = (questionId: number, option: number) =>
    setAnswers((prev) => ({ ...prev, [questionId]: { ...prev[questionId], option } }));
  const setText = (questionId: number, text: string) =>
    setAnswers((prev) => ({ ...prev, [questionId]: { ...prev[questionId], text } }));

  const answeredCount = questions.filter((q) => {
    const a = answers[q.id];
    return a && (a.option != null || (a.text ?? '').trim() !== '');
  }).length;

  const confirmSubmit = () => {
    const unanswered = questions.length - answeredCount;
    const warning = unanswered > 0 ? ` ${unanswered} question${unanswered === 1 ? '' : 's'} unanswered.` : '';
    if (window.confirm(`Submit now?${warning} You cannot change your answers afterwards.`)) {
      void handleSubmit();
    }
  };

  // ── Shared styles ────────────────────────────────────────────────────────
  const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm p-6';
  const primaryButton = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white font-bold text-sm disabled:opacity-60';

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-5">
        <Skeleton className="h-8 w-48 rounded-xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }
  if (!exam) return null;

  // ── Ready: describe the assessment and start ─────────────────────────────
  if (phase === 'ready') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-5">
        <div className={card + ' text-center'}>
          <div className="w-16 h-16 rounded-2xl bg-cyan-50 border border-cyan-100 flex items-center justify-center mx-auto mb-5">
            <BookOpen className="w-8 h-8 text-cyan-600" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 mb-2">{exam.title}</h1>
          <p className="text-sm text-slate-500">Assessment</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center">
            <Clock className="w-5 h-5 mx-auto mb-2 text-slate-400" />
            <p className="text-xl font-black text-slate-900">{exam.duration_mins} min</p>
            <p className="text-xs text-slate-500">Time limit</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center">
            <Award className="w-5 h-5 mx-auto mb-2 text-slate-400" />
            <p className="text-xl font-black text-slate-900">{exam.total_marks}</p>
            <p className="text-xs text-slate-500">Total marks</p>
          </div>
        </div>

        <div className={card}>
          <p className="text-sm text-slate-600 mb-4">
            You have one attempt. Once you start, the timer runs and you cannot restart. Your score is
            shown to you and to the creator; correct answers are not shown.
          </p>
          {message && (
            <p className="text-sm text-rose-600 mb-4 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" /> {message}
            </p>
          )}
          <button
            onClick={() => void handleStart()}
            className={primaryButton}
            style={{ background: 'linear-gradient(135deg, #06b6d4, #0891b2)', width: '100%' }}
          >
            Start assessment
          </button>
        </div>
      </div>
    );
  }

  // ── Taking ────────────────────────────────────────────────────────────────
  if (phase === 'taking') {
    const q = questions[index];
    const type = q ? questionTypeOf(q) : '';
    const current = q ? answers[q.id] : undefined;
    const urgent = timeLeft < 300;

    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-lg font-black text-slate-900">{exam.title}</h1>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-sm font-black ${urgent ? 'border-rose-300 text-rose-600' : 'border-slate-200 text-slate-700'}`}>
            <Clock className="w-4 h-4" /> {fmt(timeLeft)}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {questions.map((qq, i) => {
            const a = answers[qq.id];
            const done = a && (a.option != null || (a.text ?? '').trim() !== '');
            return (
              <button
                key={qq.id}
                onClick={() => setIndex(i)}
                className={`h-9 w-9 rounded-lg text-xs font-black border ${
                  i === index ? 'bg-cyan-500 border-cyan-500 text-white'
                  : done ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>

        {q && (
          <div className={card}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-black uppercase tracking-widest text-slate-400">
                Question {index + 1} of {questions.length}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {typeName(type)} · {q.mark} {q.mark === 1 ? 'mark' : 'marks'}
              </span>
            </div>
            <p className="text-base font-semibold text-slate-900 mb-5 whitespace-pre-wrap">{q.question_text}</p>

            {isChoiceType(type) && (
              <div className="space-y-2">
                {(q.options ?? []).map((opt, i) => {
                  const selected = current?.option === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setChoice(q.id, opt.id)}
                      className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border ${
                        selected ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black ${
                        selected ? 'bg-cyan-500 text-white' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="text-sm text-slate-800">{opt.option_value}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {type === 'short_answer' && (
              <input
                type="text"
                value={current?.text ?? ''}
                onChange={(e) => setText(q.id, e.target.value)}
                placeholder="Type your answer"
                className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-500"
              />
            )}

            {(type === 'paragraph' || type === 'essay' || type === 'theory') && (
              <textarea
                value={current?.text ?? ''}
                onChange={(e) => setText(q.id, e.target.value)}
                placeholder="Write your answer"
                rows={8}
                className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-500"
              />
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
            className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          {index < questions.length - 1 ? (
            <button
              onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-700"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <span />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-slate-200">
          <span className="text-sm text-slate-500">{answeredCount} of {questions.length} answered</span>
          <button
            onClick={confirmSubmit}
            disabled={submitting}
            className={primaryButton}
            style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
          >
            <Send className="w-4 h-4" /> {submitting ? 'Submitting…' : 'Submit'}
          </button>
        </div>
      </div>
    );
  }

  // ── Done, review, and closed: score only ─────────────────────────────────
  if (phase === 'closed') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className={card + ' text-center'}>
          <AlertCircle className="w-10 h-10 mx-auto mb-3 text-rose-500" />
          <h1 className="text-lg font-black text-slate-900 mb-2">{exam.title}</h1>
          <p className="text-sm text-slate-600 mb-5">{message ?? 'You cannot take this assessment again.'}</p>
          <button onClick={() => navigate(-1)} className="text-sm font-bold text-cyan-700">Go back</button>
        </div>
      </div>
    );
  }

  const scoreView = result && (
    <div className={card + ' text-center'}>
      {result.has_pending ? (
        <>
          <Clock className="w-10 h-10 mx-auto mb-3 text-amber-500" />
          <p className="text-2xl font-black text-slate-900 mb-2">Pending</p>
          <p className="text-sm text-slate-600">
            Some answers are waiting to be scored by the creator. Your result will appear here once they are scored.
          </p>
        </>
      ) : (
        <>
          <CheckCircle2 className="w-10 h-10 mx-auto mb-3 text-emerald-500" />
          <p className="text-4xl font-black text-slate-900 mb-1">{result.score} / {result.total}</p>
          <p className="text-sm text-slate-600">Your score</p>
        </>
      )}
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-5">
      <div className="text-center">
        <h1 className="text-xl font-black tracking-tight text-slate-900">{exam.title}</h1>
        <p className="text-sm text-slate-500">
          {phase === 'done' ? 'Your assessment has been submitted.' : 'Your result for this assessment.'}
        </p>
      </div>
      {scoreView ? scoreView : <p className="text-sm text-slate-500 text-center">No result found for this assessment.</p>}
            {exam && <TakerFeedback courseId={Number(courseId)} examId={exam.id} />}
      <div className="text-center">
        <button onClick={() => navigate(-1)} className="text-sm font-bold text-cyan-700">Go back</button>
      </div>
    </div>
  );
};

export default ExamPage;
