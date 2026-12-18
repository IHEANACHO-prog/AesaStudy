// ============================================
// AESA — Create an assessment
// PASTE TO: src/pages/AssessmentBuilderPage.tsx
//
// Questions can be typed in one at a time, or uploaded from CSV, XLSX or DOCX.
// Either way, every question appears in the editor below for checking before publishing.
// Questions with a problem are marked in red and block publishing until fixed.
// ============================================

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { assessmentBuilderApi } from '@/api/client';
import {
  QUESTION_TYPES, emptyDraft, parseDocx, parseSpreadsheet, problemsWith,
  type QuestionDraft, type QuestionType,
} from '@/lib/assessmentImport';

const TEMPLATE =
  'type,question,mark,option_a,option_b,option_c,option_d,answer,accepted_answers\n' +
  'mcq,What is 2 + 2?,1,3,4,5,6,B,\n' +
  'true_false,The Earth is round.,1,True,False,,,A,\n' +
  'short_answer,Name the capital city of Nigeria.,1,,,,,,Abuja|abuja\n' +
  'essay,Describe one benefit of learning online.,5,,,,,,\n';

const card: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 18 };
const input: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' };
const label: React.CSSProperties = { display: 'block', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b', marginBottom: 5 };
const button = (primary = false): React.CSSProperties => ({
  padding: '8px 14px', borderRadius: 8, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer',
  border: primary ? 'none' : '1px solid #cbd5e1', background: primary ? '#0891b2' : '#fff', color: primary ? '#fff' : '#334155',
});

const AssessmentBuilderPage: React.FC = () => {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<{ id: number; code: string; title: string }[]>([]);
  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [drafts, setDrafts] = useState<QuestionDraft[]>([]);
  const [importing, setImporting] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    assessmentBuilderApi.listCourses().then(setCourses).catch(() => toast.error('Could not load courses'));
  }, []);

  const problems = useMemo(() => drafts.map(problemsWith), [drafts]);
  const needAttention = problems.filter((p) => p.length > 0).length;
  const totalMarks = drafts.reduce((sum, d) => sum + d.mark, 0);

  const addQuestion = (type: QuestionType) => setDrafts((prev) => [...prev, emptyDraft(type)]);
  const patch = (id: string, change: Partial<QuestionDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const remove = (id: string) => setDrafts((prev) => prev.filter((d) => d.id !== id));
  const move = (index: number, direction: -1 | 1) =>
    setDrafts((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const changeType = (d: QuestionDraft, type: QuestionType) => {
    const fresh = emptyDraft(type);
    patch(d.id, { type, options: fresh.options, accepted: [] });
  };

  const handleFile = async (file: File) => {
    const name = file.name.toLowerCase();
    setImporting(true);
    try {
      let parsed: QuestionDraft[];
      if (name.endsWith('.csv') || name.endsWith('.xlsx') || name.endsWith('.xls')) {
        parsed = await parseSpreadsheet(file);
      } else if (name.endsWith('.docx')) {
        parsed = await parseDocx(file);
      } else {
        toast.error('Upload a CSV, XLSX or DOCX file.');
        return;
      }
      if (!parsed.length) {
        toast.error('No questions were found in that file. Check it against the template.');
        return;
      }
      setDrafts((prev) => [...prev, ...parsed]);
      toast.success(`${parsed.length} question${parsed.length === 1 ? '' : 's'} added. Check them before publishing.`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not read that file.');
    } finally {
      setImporting(false);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'assessment-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const publish = async () => {
    if (!courseId) return toast.error('Choose a course.');
    if (title.trim().length < 3) return toast.error('Give the assessment a title of at least 3 characters.');
    if (!drafts.length) return toast.error('Add at least one question.');
    if (needAttention > 0) {
      return toast.error(`Fix the ${needAttention} question${needAttention === 1 ? '' : 's'} marked in red first.`);
    }
    setPublishing(true);
    try {
      await assessmentBuilderApi.create({
        course_id: Number(courseId),
        title: title.trim(),
        duration_mins: Number(minutes),
        questions: drafts.map((d) => ({
          type: d.type,
          text: d.text.trim(),
          mark: d.mark,
          options: d.type === 'mcq' || d.type === 'true_false'
            ? d.options.filter((o) => o.text.trim() !== '').map((o) => ({ text: o.text.trim(), correct: o.correct }))
            : undefined,
          accepted_answers: d.type === 'short_answer'
            ? d.accepted.map((a) => a.trim()).filter(Boolean)
            : undefined,
        })),
      });
      toast.success('Assessment published. Everyone on the course can now take it.');
      navigate('/dashboard');
    } catch (err: any) {
      toast.error(err?.message || 'Could not publish the assessment.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>New assessment</h1>
        <p style={{ fontSize: '0.85rem', color: '#64748b', marginTop: 4 }}>
          Assessments go live as soon as you publish them. You can see every taker's score and answers from your dashboard.
        </p>
      </div>

      <div style={{ ...card, display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 14 }}>
        <div>
          <label style={label}>Course</label>
          <select style={input} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">Choose a course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
          </select>
        </div>
        <div>
          <label style={label}>Title</label>
          <input style={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Week 3 quiz" />
        </div>
        <div>
          <label style={label}>Time limit (minutes)</label>
          <input style={input} type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </div>
      </div>

      <div style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a', marginRight: 6 }}>Add questions</span>
        {QUESTION_TYPES.map((t) => (
          <button key={t.value} type="button" style={button()} onClick={() => addQuestion(t.value)}>+ {t.label}</button>
        ))}
        <span style={{ flexBasis: '100%', height: 0 }} />
        <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a', marginRight: 6 }}>Or upload</span>
        <label style={{ ...button(true), display: 'inline-block' }}>
          {importing ? 'Reading file…' : 'Upload CSV, XLSX or DOCX'}
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.docx"
            style={{ display: 'none' }}
            disabled={importing}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ''; }}
          />
        </label>
        <button type="button" style={button()} onClick={downloadTemplate}>Download CSV template</button>
      </div>

      {drafts.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
          No questions yet. Add one above, or upload a file.
        </div>
      ) : (
        drafts.map((d, index) => {
          const issues = problems[index];
          return (
            <div key={d.id} style={{ ...card, borderColor: issues.length ? '#fca5a5' : '#e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <span style={{ fontWeight: 800, color: '#0f172a' }}>Question {index + 1}</span>
                <select style={{ ...input, width: 'auto' }} value={d.type} onChange={(e) => changeType(d, e.target.value as QuestionType)}>
                  {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <label style={{ fontSize: '0.8rem', color: '#334155' }}>
                  Marks{' '}
                  <input
                    type="number" min={1} max={100} value={d.mark}
                    onChange={(e) => patch(d.id, { mark: Math.round(Number(e.target.value)) || 1 })}
                    style={{ ...input, width: 70, display: 'inline-block' }}
                  />
                </label>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  <button type="button" style={button()} onClick={() => move(index, -1)} disabled={index === 0}>Up</button>
                  <button type="button" style={button()} onClick={() => move(index, 1)} disabled={index === drafts.length - 1}>Down</button>
                  <button type="button" style={{ ...button(), color: '#b91c1c' }} onClick={() => remove(d.id)}>Delete</button>
                </span>
              </div>

              <label style={label}>Question</label>
              <textarea
                style={{ ...input, minHeight: 64 }}
                value={d.text}
                onChange={(e) => patch(d.id, { text: e.target.value })}
              />

              {(d.type === 'mcq' || d.type === 'true_false') && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={label}>Options (tick the correct one)</span>
                  {d.options.map((o, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input
                        type="radio"
                        name={`correct-${d.id}`}
                        checked={o.correct}
                        onChange={() => patch(d.id, { options: d.options.map((x, j) => ({ ...x, correct: j === i })) })}
                      />
                      <span style={{ width: 22, fontWeight: 700, color: '#64748b' }}>{String.fromCharCode(65 + i)}</span>
                      <input
                        style={input}
                        value={o.text}
                        disabled={d.type === 'true_false'}
                        placeholder={d.type === 'mcq' ? 'Option text (leave blank if not needed)' : ''}
                        onChange={(e) => patch(d.id, { options: d.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                      />
                    </div>
                  ))}
                </div>
              )}

              {d.type === 'short_answer' && (
                <div style={{ marginTop: 12 }}>
                  <label style={label}>Accepted answers (one per line; capitals and punctuation are ignored)</label>
                  <textarea
                    style={{ ...input, minHeight: 60 }}
                    value={d.accepted.join('\n')}
                    onChange={(e) => patch(d.id, { accepted: e.target.value.split('\n') })}
                  />
                </div>
              )}

              {(d.type === 'paragraph' || d.type === 'essay') && (
                <p style={{ marginTop: 12, fontSize: '0.8rem', color: '#64748b' }}>
                  Takers write their answer. You score it yourself from Assessments Published.
                </p>
              )}

              {issues.length > 0 && (
                <ul style={{ marginTop: 12, paddingLeft: 18, color: '#b91c1c', fontSize: '0.8rem' }}>
                  {issues.map((msg) => <li key={msg}>{msg}</li>)}
                </ul>
              )}
            </div>
          );
        })
      )}

      <div style={{ ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.85rem', color: '#334155' }}>
          {drafts.length} question{drafts.length === 1 ? '' : 's'} · {totalMarks} marks
          {needAttention > 0 && <span style={{ color: '#b91c1c' }}> · {needAttention} need{needAttention === 1 ? 's' : ''} attention</span>}
        </span>
        <button
          type="button"
          style={{ ...button(true), opacity: publishing || needAttention > 0 || drafts.length === 0 ? 0.5 : 1 }}
          disabled={publishing || needAttention > 0 || drafts.length === 0}
          onClick={() => void publish()}
        >
          {publishing ? 'Publishing…' : 'Publish assessment'}
        </button>
      </div>
    </div>
  );
};

export default AssessmentBuilderPage;
