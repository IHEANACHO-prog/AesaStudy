import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import OwnerFeedback from '@/components/OwnerFeedback';
import { assessmentResultsApi } from '@/api/client';
import { useTheme } from '@/contexts/ThemeContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const useT = () => {
  const { isDark } = useTheme();
  return useMemo(() => ({
    cardBg:   isDark ? '#0f131a' : '#ffffff',
    inputBg:  isDark ? 'rgba(255,255,255,0.04)' : '#f1f5f9',
    border:   isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
    textPri:  isDark ? '#f4f6fb' : '#0a101e',
    textSec:  isDark ? '#94a3b8' : '#52637a',
    textTer:  isDark ? '#64748b' : '#94a3b8',
    cyan:     '#06b6d4',
    amber:    '#f59e0b',
    shadow:   isDark ? '0 8px 32px rgba(0,0,0,0.45)' : '0 2px 16px rgba(0,0,0,0.07)',
  }), [isDark]);
};

const pct = (value: number) => `${Math.round(value)}%`;
const dateText = (value: string | null) => (value ? new Date(value).toLocaleDateString() : '');
const typeLabel = (type: string) => ({
  mcq: 'Multiple choice', true_false: 'True / false', short_answer: 'Short answer',
  paragraph: 'Paragraph', essay: 'Essay', theory: 'Essay',
} as Record<string, string>)[type] ?? type;

const AssessmentPanels: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const [results, setResults] = useState<any[] | null>(null);
  const [published, setPublished] = useState<any[] | null>(null);
  const [openExam, setOpenExam] = useState<any | null>(null);
  const [takers, setTakers] = useState<any | null>(null);
  const [loadingTakers, setLoadingTakers] = useState(false);
  const [expandedAttempt, setExpandedAttempt] = useState<number | null>(null);
  const [scoreInputs, setScoreInputs] = useState<Record<number, string>>({});

  const load = useCallback(() => {
    assessmentResultsApi.getMyResults().then(setResults).catch(() => setResults([]));
    assessmentResultsApi.getPublished().then(setPublished).catch(() => setPublished([]));
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadTakers = async (examId: number) => {
    setLoadingTakers(true);
    try {
      setTakers(await assessmentResultsApi.getTakers(examId));
    } catch (err: any) {
      toast.error(err?.message || 'Could not load the takers');
    } finally {
      setLoadingTakers(false);
    }
  };

  const openDialog = (exam: any) => {
    setOpenExam(exam);
    setTakers(null);
    setExpandedAttempt(null);
    setScoreInputs({});
    loadTakers(exam.exam_id);
  };

  const closeDialog = () => {
    setOpenExam(null);
    setTakers(null);
  };

  const saveScore = async (answerId: number, max: number) => {
    const raw = scoreInputs[answerId];
    const value = Number(raw);
    if (raw === undefined || raw === '' || Number.isNaN(value) || value < 0 || value > max) {
      toast.error(`Enter a score between 0 and ${max}.`);
      return;
    }
    try {
      await assessmentResultsApi.gradeAnswer(answerId, value);
      toast.success('Score saved.');
      if (openExam) await loadTakers(openExam.exam_id);
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save the score');
    }
  };

  const panel: React.CSSProperties = {
    background: t.cardBg, border: `1px solid ${t.border}`, borderRadius: 18,
    boxShadow: t.shadow, overflow: 'hidden',
  };
  const head: React.CSSProperties = { padding: '18px 22px', borderBottom: `1px solid ${t.border}` };
  const rowButton: React.CSSProperties = {
    display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center',
    gap: 12, padding: '14px 22px', background: 'none', border: 'none',
    borderBottom: `1px solid ${t.border}`, cursor: 'pointer', textAlign: 'left',
  };
  const pill = (text: string, colour: string): React.CSSProperties => ({
    fontSize: '0.7rem', fontWeight: 700, padding: '3px 8px', borderRadius: 999,
    color: colour, border: `1px solid ${colour}`, whiteSpace: 'nowrap',
  });
  const muted: React.CSSProperties = { fontSize: '0.75rem', color: t.textTer };

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }} className="lg:grid-cols-2">
        <div style={panel}>
          <div style={head}>
            <p style={{ fontWeight: 700, fontSize: '0.875rem', color: t.textPri }}>My Results</p>
            <p style={{ ...muted, marginTop: 2 }}>Your scores on assessments you have taken</p>
          </div>
          {results === null ? (
            <p style={{ padding: 22, ...muted }}>Loading…</p>
          ) : results.length === 0 ? (
            <p style={{ padding: 22, ...muted }}>You have not taken any assessments yet.</p>
          ) : results.map((r) => (
            <button
              key={r.attempt_id}
              style={rowButton}
              onClick={() => navigate(`/courses/${r.course_id}/exam/${r.exam_id}?review=true`)}
            >
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem', color: t.textPri }}>{r.exam_title}</span>
                <span style={muted}>{r.course_title} · {dateText(r.submitted_at)}</span>
              </span>
              {r.has_pending ? (
                <span style={pill('Pending', t.amber)}>Pending</span>
              ) : (
                <span style={pill(`${r.score}/${r.total}`, t.cyan)}>{r.score}/{r.total}</span>
              )}
            </button>
          ))}
        </div>

        <div style={panel}>
          <div style={head}>
            <p style={{ fontWeight: 700, fontSize: '0.875rem', color: t.textPri }}>Assessments Published</p>
            <p style={{ ...muted, marginTop: 2 }}>Tap an assessment to see its participants and their responses</p>
            <button type="button" onClick={() => navigate('/assessments/new')} style={{ marginTop: 10, padding: '7px 12px', borderRadius: 8, border: 'none', background: '#0891b2', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>+ New assessment</button>
          </div>
          {published === null ? (
            <p style={{ padding: 22, ...muted }}>Loading…</p>
          ) : published.length === 0 ? (
            <p style={{ padding: 22, ...muted }}>You have not published any assessments yet.</p>
          ) : published.map((e) => (
            <button key={e.exam_id} style={rowButton} onClick={() => openDialog(e)}>
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem', color: t.textPri }}>{e.exam_title}</span>
                <span style={muted}>{e.course_title} · {e.takers} {e.takers === 1 ? 'taker' : 'takers'}</span>
              </span>
              <span style={{ textAlign: 'right', ...muted }}>
                {e.average === null
                  ? (e.takers > 0 ? 'Awaiting scores' : 'No takers yet')
                  : `Avg ${pct(e.average)} · High ${pct(e.highest)} · Low ${pct(e.lowest)}`}
                {e.pending > 0 && <span style={{ display: 'block', color: t.amber }}>{e.pending} pending</span>}
              </span>
            </button>
          ))}
        </div>
      </div>

      <Dialog open={openExam !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent style={{ maxWidth: 760, maxHeight: '85vh', overflowY: 'auto' }}>
          <DialogHeader>
            <DialogTitle>{openExam?.exam_title}</DialogTitle>
          </DialogHeader>
                  {openExam && <OwnerFeedback examId={openExam.exam_id} />}

          {loadingTakers || !takers ? (
            <p style={muted}>Loading takers…</p>
          ) : takers.takers.length === 0 ? (
            <p style={muted}>No one has taken this assessment yet.</p>
          ) : takers.takers.map((tk: any) => (
            <div key={tk.attempt_id} style={{ borderBottom: `1px solid ${t.border}`, padding: '12px 0' }}>
              <button
                onClick={() => setExpandedAttempt(expandedAttempt === tk.attempt_id ? null : tk.attempt_id)}
                style={{ ...rowButton, padding: '6px 0', borderBottom: 'none' }}
              >
                <span style={{ fontWeight: 600, fontSize: '0.84rem', color: t.textPri }}>{tk.student_name}</span>
                {tk.has_pending
                  ? <span style={pill('Pending', t.amber)}>Pending</span>
                  : <span style={pill(`${tk.score}/${takers.total_marks}`, t.cyan)}>{tk.score}/{takers.total_marks}</span>}
              </button>

              {expandedAttempt === tk.attempt_id && tk.answers.map((a: any, index: number) => (
                <div key={a.question_id} style={{ margin: '10px 0', padding: 12, borderRadius: 12, background: t.inputBg }}>
                  <p style={{ fontSize: '0.82rem', fontWeight: 600, color: t.textPri }}>
                    {index + 1}. {a.question_text}
                  </p>
                  <p style={muted}>{typeLabel(a.question_type)} · {a.mark} {a.mark === 1 ? 'mark' : 'marks'}</p>

                  {(a.question_type === 'mcq' || a.question_type === 'true_false') && (
                    <p style={{ fontSize: '0.78rem', color: t.textSec, marginTop: 6 }}>
                      Answer given: {a.selected_option ?? 'Not answered'} · Correct: {a.correct_answer ?? '—'} · Score: {a.score}
                    </p>
                  )}

                  {a.question_type === 'short_answer' && (
                    <p style={{ fontSize: '0.78rem', color: t.textSec, marginTop: 6 }}>
                      Answer given: {a.answer_text ?? 'Not answered'} · Accepted: {a.accepted_answers.join(', ') || '—'} · Score: {a.score}
                    </p>
                  )}

                  {a.question_type !== 'mcq' && a.question_type !== 'true_false' && a.question_type !== 'short_answer' && (
                    <div style={{ marginTop: 6 }}>
                      <p style={{ fontSize: '0.78rem', color: t.textSec, whiteSpace: 'pre-wrap' }}>
                        {a.answer_text ?? 'Not answered'}
                      </p>
                      {a.is_graded ? (
                        <p style={{ ...muted, marginTop: 6 }}>Scored: {a.score} of {a.mark}</p>
                      ) : (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                          <input
                            type="number"
                            min={0}
                            max={a.mark}
                            value={scoreInputs[a.answer_id] ?? ''}
                            onChange={(e) => setScoreInputs({ ...scoreInputs, [a.answer_id]: e.target.value })}
                            placeholder={`0 – ${a.mark}`}
                            style={{ width: 110, padding: '6px 8px', borderRadius: 8, border: `1px solid ${t.border}`, background: t.cardBg, color: t.textPri }}
                          />
                          <button
                            onClick={() => saveScore(a.answer_id, a.mark)}
                            style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: t.cyan, color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Save score
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AssessmentPanels;
