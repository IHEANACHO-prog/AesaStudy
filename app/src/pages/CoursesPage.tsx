// ============================================
// AESA — Courses (every course, every level; filters and enrolment)
// PASTE TO: src/pages/CoursesPage.tsx
//
// Filters are combined and kept in the web address, so they survive a refresh:
//   semester (All / 1st / 2nd), level (All / 100 / 200 / 300), department, search.
// Enrolment is recorded in the database. A student can enrol once per course and unenrol at any time.
// ============================================

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/useAuth';
import { useTheme } from '@/contexts/ThemeContext';
import { courseApi, courseCatalogApi, departmentApi, levelApi, enrollmentApi } from '@/api/client';
import type { Course, Department, Level } from '@/types';
import { BookOpen, CheckCircle2, ChevronRight, Plus, Search, X } from 'lucide-react';

const SEMESTERS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All courses' },
  { value: 'FIRST', label: '1st semester' },
  { value: 'SECOND', label: '2nd semester' },
];

const useTokens = () => {
  const { isDark } = useTheme();
  return {
    isDark,
    raised:   isDark ? '#0c1120' : '#ffffff',
    border:   isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
    textPri:  isDark ? '#f0f4ff' : '#0a101e',
    textSec:  isDark ? '#8899b4' : '#52637a',
    textTer:  isDark ? '#5b6b85' : '#9badbe',
    cyan:     isDark ? '#22d3ee' : '#0891b2',
    green:    isDark ? '#34d399' : '#059669',
    greenDim: isDark ? 'rgba(52,211,153,0.12)' : 'rgba(5,150,105,0.08)',
    subtle:   isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
    field:    isDark ? '#111827' : '#ffffff',
  };
};
type Tokens = ReturnType<typeof useTokens>;

const fieldStyle = (t: Tokens): React.CSSProperties => ({
  padding: '9px 12px', borderRadius: 10, border: `1px solid ${t.border}`,
  background: t.field, color: t.textPri, fontSize: '0.85rem', outline: 'none',
});

const CoursesPage: React.FC = () => {
  const t = useTokens();
  const { user, isAdmin } = useAuth() as any;
  const [params, setParams] = useSearchParams();

  const semester = params.get('semester') ?? 'ALL';
  const level = params.get('level') ?? 'ALL';
  const dept = params.get('dept') ?? 'ALL';
  const query = params.get('q') ?? '';

  const setFilter = (key: string, value: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!value || value === 'ALL') next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  };

  const [courses, setCourses] = useState<Course[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<number>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [all, lvls, depts, mine] = await Promise.all([
        courseCatalogApi.getAll(),
        levelApi.getAll(),
        departmentApi.getAll(),
        user ? enrollmentApi.getMyEnrollments() : Promise.resolve([]),
      ]);
      setCourses(all);
      setLevels([...lvls].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
      setDepartments(depts);
      setEnrolledIds(new Set(mine.map((e: any) => Number(e.course.id))));
    } catch (err: any) {
      toast.error(err?.message || 'Could not load courses');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const toggleEnrolment = async (course: Course) => {
    const id = Number(course.id);
    const enrolled = enrolledIds.has(id);
    setBusyIds((prev) => new Set(prev).add(id));
    try {
      if (enrolled) {
        await courseCatalogApi.unenroll(id);
        setEnrolledIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
        toast.success(`You have unenrolled from ${course.code}.`);
      } else {
        try {
          await courseApi.enroll(id);
        } catch (err: any) {
          // Already enrolled: the database allows one enrolment per course, so treat it as done.
          if (!String(err?.message ?? '').includes('duplicate')) throw err;
        }
        setEnrolledIds((prev) => new Set(prev).add(id));
        toast.success(`Enrolled in ${course.code}.`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not update your enrolment. Please try again.');
    } finally {
      setBusyIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((c) =>
      (semester === 'ALL' || c.semester === semester) &&
      (level === 'ALL' || String(c.level?.id) === level) &&
      (dept === 'ALL' || String(c.department?.id) === dept) &&
      (!q || c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)),
    );
  }, [courses, semester, level, dept, query]);

  const semesterLabel = SEMESTERS.find((s) => s.value === semester)?.label ?? 'All courses';
  const levelLabel = level === 'ALL' ? 'All levels' : levels.find((l) => String(l.id) === level)?.name ?? '';
  const anyFilter = semester !== 'ALL' || level !== 'ALL' || dept !== 'ALL' || query !== '';

  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: '8px 14px', borderRadius: 999, border: `1px solid ${active ? t.cyan : t.border}`,
    background: active ? t.subtle : 'transparent', color: active ? t.cyan : t.textSec,
    fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer',
  });

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: t.textPri, margin: 0 }}>Courses</h1>
          <p style={{ fontSize: '0.85rem', color: t.textSec, marginTop: 4 }}>
            Browse every course across all levels. Enrol to add a course to your learning.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setCreating((v) => !v)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 10, border: 'none', background: t.cyan, color: '#001a20', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
            <Plus size={15} /> New course
          </button>
        )}
      </div>

      {creating && isAdmin && (
        <CreateCourse t={t} levels={levels} departments={departments}
          onClose={() => setCreating(false)}
          onCreated={() => { setCreating(false); void load(); }} />
      )}

      <div style={{ background: t.raised, border: `1px solid ${t.border}`, borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {SEMESTERS.map((s) => (
            <button key={s.value} type="button" style={tabStyle(semester === s.value)} onClick={() => setFilter('semester', s.value)}>
              {s.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: t.textTer }} />
            <input
              value={query}
              onChange={(e) => setFilter('q', e.target.value)}
              placeholder="Search by code or title"
              style={{ ...fieldStyle(t), width: '100%', paddingLeft: 34, boxSizing: 'border-box' }}
            />
          </div>
          <select value={level} onChange={(e) => setFilter('level', e.target.value)} style={fieldStyle(t)}>
            <option value="ALL">All levels</option>
            {levels.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
          </select>
          <select value={dept} onChange={(e) => setFilter('dept', e.target.value)} style={fieldStyle(t)}>
            <option value="ALL">All departments</option>
            {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
          </select>
          {anyFilter && (
            <button type="button" onClick={() => setParams({}, { replace: true })}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '9px 12px', borderRadius: 10, border: `1px solid ${t.border}`, background: 'transparent', color: t.textSec, fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
              <X size={13} /> Clear filters
            </button>
          )}
        </div>

        <p style={{ fontSize: '0.8rem', color: t.textTer }}>
          {loading ? 'Loading courses…' : `${filtered.length} ${filtered.length === 1 ? 'course' : 'courses'} · ${semesterLabel} · ${levelLabel}`}
        </p>
      </div>

      {loading ? null : filtered.length === 0 ? (
        <div style={{ background: t.raised, border: `1px dashed ${t.border}`, borderRadius: 16, padding: 32, textAlign: 'center' }}>
          <BookOpen size={28} color={t.textTer} />
          <p style={{ color: t.textSec, fontSize: '0.9rem', marginTop: 10 }}>No courses match these filters.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {filtered.map((course) => {
            const id = Number(course.id);
            const enrolled = enrolledIds.has(id);
            const busy = busyIds.has(id);
            return (
              <div key={course.id} style={{ background: t.raised, border: `1px solid ${enrolled ? t.green : t.border}`, borderRadius: 16, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.06em', color: t.textTer }}>
                    {course.semester === 'FIRST' ? '1ST SEMESTER' : '2ND SEMESTER'}
                  </span>
                  {enrolled && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.7rem', fontWeight: 700, color: t.green, background: t.greenDim, padding: '3px 8px', borderRadius: 999 }}>
                      <CheckCircle2 size={12} /> Enrolled
                    </span>
                  )}
                </div>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: t.textPri, margin: 0 }}>{course.code}</h3>
                  <p style={{ fontSize: '0.85rem', color: t.textSec, marginTop: 2 }}>{course.title}</p>
                </div>
                <p style={{ fontSize: '0.75rem', color: t.textTer }}>
                  {course.level?.name ?? ''}{course.department?.name ? ` · ${course.department.name}` : ''}
                </p>
                <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleEnrolment(course)}
                    style={{
                      padding: '8px 14px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 700,
                      cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1,
                      border: enrolled ? `1px solid ${t.border}` : 'none',
                      background: enrolled ? 'transparent' : t.cyan,
                      color: enrolled ? t.textSec : '#001a20',
                    }}
                  >
                    {busy ? 'Saving…' : enrolled ? 'Unenrol' : 'Enrol'}
                  </button>
                  <Link to={`/courses/${course.id}`} style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: '0.8rem', fontWeight: 700, color: t.cyan, textDecoration: 'none' }}>
                    View course <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CreateCourse: React.FC<{ t: Tokens; levels: Level[]; departments: Department[]; onClose: () => void; onCreated: () => void }> =
  ({ t, levels, departments, onClose, onCreated }) => {
    const [form, setForm] = useState({ code: '', title: '', semester: 'FIRST', level: '', department: '' });
    const [saving, setSaving] = useState(false);

    const submit = async () => {
      if (!form.code.trim() || !form.title.trim() || !form.level || !form.department) {
        toast.error('Fill in the code, title, level and department.');
        return;
      }
      setSaving(true);
      try {
        await courseApi.create({
          code: form.code.trim(), title: form.title.trim(), semester: form.semester as 'FIRST' | 'SECOND',
          level: Number(form.level), department: Number(form.department),
        });
        toast.success('Course created.');
        onCreated();
      } catch (err: any) {
        toast.error(err?.message || 'Could not create the course.');
      } finally {
        setSaving(false);
      }
    };

    return (
      <div style={{ background: t.raised, border: `1px solid ${t.border}`, borderRadius: 16, padding: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <input placeholder="Code (e.g. EDA 105)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} style={fieldStyle(t)} />
        <input placeholder="Course title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} style={fieldStyle(t)} />
        <select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} style={fieldStyle(t)}>
          <option value="FIRST">1st semester</option>
          <option value="SECOND">2nd semester</option>
        </select>
        <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} style={fieldStyle(t)}>
          <option value="">Level</option>
          {levels.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
        </select>
        <select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} style={fieldStyle(t)}>
          <option value="">Department</option>
          {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
        </select>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" onClick={() => void submit()} disabled={saving}
            style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: t.cyan, color: '#001a20', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
            {saving ? 'Saving…' : 'Create course'}
          </button>
          <button type="button" onClick={onClose}
            style={{ padding: '9px 14px', borderRadius: 10, border: `1px solid ${t.border}`, background: 'transparent', color: t.textSec, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    );
  };

export default CoursesPage;
