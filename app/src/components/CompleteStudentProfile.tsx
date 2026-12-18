import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/useAuth';
import { departmentApi, levelApi } from '@/api/client';
import { requireSupabase } from '@/lib/supabase';
import type { Department, Level } from '@/types';

// Shown on the Profile page only to students whose academic record is missing
// (for example, when sign-up did not store their department and level).
const CompleteStudentProfile: React.FC = () => {
  const { user, studentProfile } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [matric, setMatric] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const needed = Boolean(user) && user?.role === 'student' && !studentProfile && !saved;

  useEffect(() => {
    if (!needed) return;
    Promise.all([departmentApi.getAll(), levelApi.getAll()])
      .then(([d, l]) => { setDepartments(d); setLevels(l); })
      .catch(() => toast.error('Could not load departments and levels'));
  }, [needed]);

  if (!needed) return null;

  const handleSave = async () => {
    if (!departmentId || !levelId || !matric.trim()) {
      toast.error('Choose your department and level, and enter your matric number.');
      return;
    }
    setSaving(true);
    try {
      const db = requireSupabase();
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData.session?.user.id;
      if (!userId) throw new Error('Please sign in again.');

      const { error } = await db.from('student_profiles').upsert(
        {
          user_id: userId,
          department_id: Number(departmentId),
          level_id: Number(levelId),
          matric_number: matric.trim(),
        },
        { onConflict: 'user_id' },
      );
      if (error) throw error;

      setSaved(true);
      toast.success('Profile saved. Reload the page to see your courses.');
    } catch (err: any) {
      const message: string = err?.message ?? '';
      toast.error(
        message.includes('duplicate')
          ? 'That matric number is already registered to another student.'
          : message || 'Could not save your profile',
      );
    } finally {
      setSaving(false);
    }
  };

  const fieldStyle: React.CSSProperties = {
    width: '100%', padding: '9px 11px', borderRadius: 8,
    border: '1.5px solid #e2e8f0', background: '#f8fafc',
    fontSize: '0.86rem', color: '#0f172a', outline: 'none',
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '0.62rem', fontWeight: 700,
    letterSpacing: '0.09em', textTransform: 'uppercase', color: '#94a3b8', marginBottom: 5,
  };

  return (
    <div
      style={{
        marginTop: 18, background: '#fff', borderRadius: 18,
        border: '1px solid #fde68a', padding: '20px 26px',
      }}
    >
      <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#92400e', margin: '0 0 4px' }}>
        Complete your student profile
      </h3>
      <p style={{ fontSize: '0.75rem', color: '#64748b', margin: '0 0 16px' }}>
        Your department, level and matric number are needed to show your courses and let you enrol.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div>
          <label style={labelStyle}>Department</label>
          <select style={fieldStyle} value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
            <option value="">Select department</option>
            {departments.map(d => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
          </select>
        </div>

        <div>
          <label style={labelStyle}>Level</label>
          <select style={fieldStyle} value={levelId} onChange={e => setLevelId(e.target.value)}>
            <option value="">Select level</option>
            {levels.map(l => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
          </select>
        </div>

        <div style={{ gridColumn: '1 / -1' }}>
          <label style={labelStyle}>Matric number</label>
          <input style={fieldStyle} value={matric} onChange={e => setMatric(e.target.value)} placeholder="e.g. 2019/123456" />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            padding: '9px 18px', borderRadius: 10, border: 'none', cursor: saving ? 'default' : 'pointer',
            background: 'linear-gradient(135deg,#06b6d4,#0891b2)', color: '#fff',
            fontSize: '0.8rem', fontWeight: 700, opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </div>
  );
};

export default CompleteStudentProfile;
