import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { assessmentFeedbackApi, questionApi } from '@/api/client';
import type { Question } from '@/types';

const TakerFeedback: React.FC<{ courseId: number; examId: number }> = ({ courseId, examId }) => {
  const [stars, setStars] = useState<number | null>(null);
  const [hover, setHover] = useState<number>(0);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showReport, setShowReport] = useState(false);
  const [questionId, setQuestionId] = useState('');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    assessmentFeedbackApi.getMyRating(examId).then(setStars).catch(() => setStars(null));
    questionApi.getByExam(courseId, examId).then(setQuestions).catch(() => setQuestions([]));
  }, [courseId, examId]);

  const rate = async (value: number) => {
    try {
      await assessmentFeedbackApi.rate(examId, value);
      setStars(value);
      toast.success('Thanks for rating this assessment.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save your rating.');
    }
  };

  const sendReport = async () => {
    if (!questionId) {
      toast.error('Choose the question you want to report.');
      return;
    }
    if (reason.trim().length < 3) {
      toast.error('Describe the problem in a few words.');
      return;
    }
    setSending(true);
    try {
      await assessmentFeedbackApi.reportQuestion(examId, Number(questionId), reason);
      toast.success('Report sent to the creator.');
      setQuestionId('');
      setReason('');
      setShowReport(false);
    } catch (err: any) {
      toast.error(err?.message || 'Could not send the report.');
    } finally {
      setSending(false);
    }
  };

  const box: React.CSSProperties = {
    marginTop: 20, padding: 18, borderRadius: 16, border: '1px solid #e2e8f0', background: '#fff',
  };
  const muted: React.CSSProperties = { fontSize: '0.8rem', color: '#64748b' };

  return (
    <div style={box}>
      <p style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', marginBottom: 8 }}>Rate this assessment</p>
      <div style={{ display: 'flex', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => void rate(n)}
            style={{
              fontSize: '1.5rem', border: 'none', background: 'none', cursor: 'pointer',
              color: n <= (hover || stars || 0) ? '#f59e0b' : '#cbd5e1',
            }}
          >
            ★
          </button>
        ))}
      </div>
      {stars && <p style={{ ...muted, marginTop: 4 }}>You rated this {stars} of 5.</p>}

      <div style={{ marginTop: 16, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
        {!showReport ? (
          <button
            type="button"
            onClick={() => setShowReport(true)}
            style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0e7490', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
          >
            Report a question
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <select
              value={questionId}
              onChange={(e) => setQuestionId(e.target.value)}
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            >
              <option value="">Choose a question</option>
              {questions.map((q, i) => (
                <option key={q.id} value={String(q.id)}>
                  {i + 1}. {q.question_text.slice(0, 80)}
                </option>
              ))}
            </select>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="What is wrong with this question? (for example, the correct answer is missing or the wording is unclear)"
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => void sendReport()}
                disabled={sending}
                style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0891b2', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
              >
                {sending ? 'Sending…' : 'Send report'}
              </button>
              <button
                type="button"
                onClick={() => setShowReport(false)}
                style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TakerFeedback;
