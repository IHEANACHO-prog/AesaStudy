import React, { useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { assessmentFeedbackApi } from '@/api/client';

type Report = { id: number; question_text: string; reason: string; status: string; created_at: string };

const OwnerFeedback: React.FC<{ examId: number }> = ({ examId }) => {
  const [average, setAverage] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [reports, setReports] = useState<Report[] | null>(null);

  const load = useCallback(() => {
    assessmentFeedbackApi.getOwnerFeedback(examId)
      .then((data) => {
        setAverage(data.average);
        setCount(data.count);
        setReports(data.reports);
      })
      .catch((err: any) => {
        toast.error(err?.message || 'Could not load feedback');
        setReports([]);
      });
  }, [examId]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: number, status: 'open' | 'resolved' | 'dismissed') => {
    try {
      await assessmentFeedbackApi.setReportStatus(id, status);
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update the report');
    }
  };

  return (
    <div style={{ borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', padding: 14, marginBottom: 14 }}>
      <p style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>Feedback</p>
      <p style={{ fontSize: '0.8rem', color: '#475569', marginTop: 4 }}>
        {count === 0
          ? 'No ratings yet.'
          : `Average rating ${average?.toFixed(1)} of 5 from ${count} ${count === 1 ? 'rating' : 'ratings'}.`}
      </p>

      <p style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a', marginTop: 12 }}>Question reports</p>
      {reports === null ? (
        <p style={{ fontSize: '0.8rem', color: '#64748b' }}>Loading…</p>
      ) : reports.length === 0 ? (
        <p style={{ fontSize: '0.8rem', color: '#64748b' }}>No reports.</p>
      ) : reports.map((r) => (
        <div key={r.id} style={{ marginTop: 8, padding: 10, borderRadius: 10, background: '#fff', border: '1px solid #e2e8f0' }}>
          <p style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0f172a' }}>{r.question_text}</p>
          <p style={{ fontSize: '0.78rem', color: '#334155', marginTop: 4, whiteSpace: 'pre-wrap' }}>{r.reason}</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: r.status === 'open' ? '#b45309' : '#047857' }}>
              {r.status}
            </span>
            {r.status === 'open' && (
              <>
                <button type="button" onClick={() => void setStatus(r.id, 'resolved')}
                  style={{ fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', cursor: 'pointer' }}>
                  Mark resolved
                </button>
                <button type="button" onClick={() => void setStatus(r.id, 'dismissed')}
                  style={{ fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', cursor: 'pointer' }}>
                  Dismiss
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export default OwnerFeedback;
