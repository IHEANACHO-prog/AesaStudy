// ── Assessment feedback: ratings and question reports ──────────────────────────
export const assessmentFeedbackApi = {
  // The signed-in user's own rating for an assessment, or null.
  async getMyRating(examId: number): Promise<number | null> {
    const user = await currentAuthUser();
    const { data, error } = await db()
      .from('assessment_ratings')
      .select('stars')
      .eq('exam_id', examId)
      .eq('user_id', user.id)
      .maybeSingle();
    throwIfError(error);
    return data ? Number(data.stars) : null;
  },

  async rate(examId: number, stars: number): Promise<void> {
    const user = await currentAuthUser();
    const { error } = await db()
      .from('assessment_ratings')
      .upsert({ exam_id: examId, user_id: user.id, stars }, { onConflict: 'exam_id,user_id' });
    throwIfError(error);
  },

  async reportQuestion(examId: number, questionId: number, reason: string): Promise<void> {
    const user = await currentAuthUser();
    const { error } = await db()
      .from('question_reports')
      .insert({ exam_id: examId, question_id: questionId, user_id: user.id, reason: reason.trim() });
    throwIfError(error);
  },

  // Owner view: average rating, number of ratings, and every report.
  async getOwnerFeedback(examId: number) {
    const [{ data: ratings, error: ratingError }, { data: reports, error: reportError }] = await Promise.all([
      db().from('assessment_ratings').select('stars').eq('exam_id', examId),
      db()
        .from('question_reports')
        .select('id,reason,status,created_at,question:exam_questions(question_text)')
        .eq('exam_id', examId)
        .order('created_at', { ascending: false }),
    ]);
    throwIfError(ratingError);
    throwIfError(reportError);
    const stars = (ratings ?? []).map((r: any) => Number(r.stars));
    return {
      average: stars.length ? stars.reduce((a: number, b: number) => a + b, 0) / stars.length : null,
      count: stars.length,
      reports: (reports ?? []).map((r: any) => ({
        id: Number(r.id),
        question_text: r.question?.question_text ?? '',
        reason: r.reason as string,
        status: r.status as string,
        created_at: r.created_at as string,
      })),
    };
  },

  async setReportStatus(reportId: number, status: 'open' | 'resolved' | 'dismissed'): Promise<void> {
    const { error } = await db().from('question_reports').update({ status }).eq('id', reportId);
    throwIfError(error);
  },
};

// AESAStudy service layer — Supabase implementation.
// The React pages and visual components remain unchanged; this module preserves
// the existing API method names and response shapes where possible.

import type {
  Department, Level, Course, Topic, Exam, Question, Option, Attempt,
  Performance, Progress, ForumPost, ForumReply, Enrollment, Student,
  Instructor, LectureNote, MediaResource, SAQuestion, SAResult, ExamResultRow,
  User,
} from '@/types';
import { requireSupabase, supabase } from '@/lib/supabase';
import { getOfflineRecord, saveOfflineRecord } from '@/lib/offlineStore';

const db = () => requireSupabase();
const throwIfError = (error: { message?: string } | null) => {
  if (error) throw new Error(error.message || 'AESAStudy request failed.');
};

async function currentAuthUser() {
  // getSession reads the persisted local session; unlike getUser(), it does not
  // require a network round-trip when a learner is working offline.
  const { data, error } = await db().auth.getSession();
  throwIfError(error);
  if (!data.session?.user) throw new Error('Please sign in to continue.');
  return data.session.user;
}

async function currentProfile() {
  const authUser = await currentAuthUser();
  const { data: profile, error } = await db()
    .from('profiles')
    .select('id, legacy_id, username, first_name, last_name, role, profile_picture_url, created_at')
    .eq('id', authUser.id)
    .single();
  throwIfError(error);
  return { authUser, profile };
}

function mapUser(profile: any, email = ''): User {
  return {
    id: Number(profile.legacy_id),
    username: profile.username,
    first_name: profile.first_name ?? '',
    last_name: profile.last_name ?? '',
    email,
    role: profile.role,
    profile_picture: profile.profile_picture_url ?? null,
    date_joined: profile.created_at ?? null,
    is_staff: profile.role === 'admin' || profile.role === 'instructor',
  };
}

const COURSE_RELATION_SELECT = '*,level:levels(*),department:departments(*),instructor:instructor_profiles!courses_instructor_id_fkey(id,staff_id,department:departments(*),user:profiles!instructor_profiles_user_id_fkey(id,legacy_id,username,first_name,last_name,role,profile_picture_url,created_at))';

function mapCourse(row: any): Course {
  const instructorRow = row.instructor;
  const instructor = instructorRow ? {
    id: Number(instructorRow.id),
    user: mapProfileRecord(instructorRow.user),
    department: instructorRow.department ?? null,
    staff_id: instructorRow.staff_id ?? '',
    level: [],
  } : null;
  return {
    id: Number(row.id), code: row.code, title: row.title, semester: row.semester,
    level: row.level ?? { id: row.level_id, name: '' },
    department: row.department ?? { id: row.department_id, name: '', faculty: '' },
    instructor,
  } as Course;
}

function mapTopic(row: any): Topic {
  return { id: Number(row.id), name: row.name, course_details: row.course ? mapCourse(row.course) : undefined };
}

function mapExam(row: any): Exam {
  return { ...row, id: Number(row.id), course: Number(row.course_id ?? row.course) } as Exam;
}

function mapQuestion(row: any): Question {
  const options = (row.options ?? row.exam_options ?? []).map((option: any) => ({
    id: Number(option.id), question: Number(option.question_id ?? option.question),
    option_value: option.option_text ?? option.option_value,
    ...(typeof option.is_answer === 'boolean' ? { is_answer: option.is_answer } : {}),
  }));
  return {
    id: Number(row.id), exam: Number(row.exam_id ?? row.exam),
    question_text: row.question_text,
    questin_type: row.question_type ?? row.questin_type ?? 'mcq',
    mark: Number(row.mark ?? 1), options,
  } as Question;
}

function mapProfileRecord(row: any): User {
  return {
    id: Number(row.legacy_id), username: row.username,
    first_name: row.first_name ?? '', last_name: row.last_name ?? '',
    email: row.email ?? '', role: row.role,
    profile_picture: row.profile_picture_url ?? null,
    date_joined: row.created_at ?? null,
    is_staff: row.role === 'admin' || row.role === 'instructor',
  };
}

function formFile(data: FormData, key: string): File | null {
  const value = data.get(key);
  return value instanceof File && value.size ? value : null;
}

async function safeCache<T>(key: string, value?: T): Promise<T | null> {
  try {
    if (value !== undefined) { await saveOfflineRecord(key, value); return value; }
    return await getOfflineRecord<T>(key);
  } catch { return null; }
}

function offlineUnavailable(message: string) {
  return new Error(`${message} Connect to the internet and try again.`);
}

async function cacheRemoteAsset(url: string | null | undefined, key: string): Promise<void> {
  if (!url || typeof navigator === 'undefined' || !navigator.onLine) return;
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (response.ok) await safeCache(key, await response.blob());
  } catch { /* Online use should not fail because optional offline caching failed. */ }
}

async function resolveAssetForCurrentConnection(url: string | null | undefined, key: string): Promise<string | null> {
  if (!url) return null;
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void cacheRemoteAsset(url, key);
    return url;
  }
  const blob = await safeCache<Blob>(key);
  return blob ? URL.createObjectURL(blob) : null;
}

async function uploadPublicFile(bucket: string, file: File, folder: string) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${Date.now()}-${safeName}`;
  const { error } = await db().storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type || undefined });
  throwIfError(error);
  const { data } = db().storage.from(bucket).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

// ── Compatibility helpers (the auth context uses Supabase's own session store) ─
export const getToken = () => null;
export const getRefresh = () => null;
export const setTokens = (_access: string, _refresh: string) => undefined;
export const clearToken = () => {
  ['aesa_access', 'aesa_refresh', 'aesa_username', 'aesa_user_id', 'aesa_role', 'aesa_uid'].forEach((key) => localStorage.removeItem(key));
};
export const setUserData = (userId: number, username: string) => {
  localStorage.setItem('aesa_user_id', String(userId));
  localStorage.setItem('aesa_username', username);
};
export const getUserData = () => ({
  userId: localStorage.getItem('aesa_user_id') ? Number(localStorage.getItem('aesa_user_id')) : null,
  username: localStorage.getItem('aesa_username'),
});
export const refreshAccessToken = async () => {
  const { error } = await db().auth.refreshSession();
  throwIfError(error);
};

// ── Authentication and profiles ─────────────────────────────────────────────
export const authApi = {
  async registerStudent(data: any) {
    const { error } = await db().auth.signUp({
      email: data.email,
      password: data.password,
      options: { data: {
        username: data.username, first_name: data.first_name, last_name: data.last_name,
        registration_type: 'student', department_id: Number(data.department),
        level_id: Number(data.level), matric_number: data.matric_number,
      } },
    });
    throwIfError(error);
    return { message: 'Student account created. Confirm your email if email verification is enabled.' };
  },
  async registerInstructor(data: any) {
    const { error } = await db().auth.signUp({
      email: data.email,
      password: data.password,
      options: { data: {
        username: data.username, first_name: data.first_name, last_name: data.last_name,
        registration_type: 'instructor', department_id: Number(data.department),
        level_id: Number(Array.isArray(data.level) ? data.level[0] : data.level), staff_id: data.staff_id,
      } },
    });
    throwIfError(error);
    return { message: 'Account created. Instructor access requires administrator approval.' };
  },
  async registerAdmin(_data: any) {
    throw new Error('Administrator accounts cannot be self-registered. An existing administrator must grant this role.');
  },
  async login(data: { username: string; password: string }) {
    const { data: sessionData, error: loginError } = await db().functions.invoke('username-login', { body: data });
    throwIfError(loginError);
    if (!sessionData?.access_token || !sessionData?.refresh_token) throw new Error('Invalid username/email or password.');
    const { error: sessionError } = await db().auth.setSession({ access_token: sessionData.access_token, refresh_token: sessionData.refresh_token });
    throwIfError(sessionError);
    return authApi.getCurrentUser();
  },
  async getCurrentUser() {
    const { authUser, profile } = await currentProfile();
    const { data: student } = await db().from('student_profiles')
      .select('id, matric_number, department:departments(*), level:levels(*)')
      .eq('user_id', authUser.id).maybeSingle();
    const { data: instructor } = await db().from('instructor_profiles')
      .select('id, staff_id, department:departments(*)')
      .eq('user_id', authUser.id).maybeSingle();
    let instructorLevels: any[] = [];
    if (instructor) {
      const { data } = await db().from('instructor_levels').select('level:levels(*)').eq('instructor_id', instructor.id);
      instructorLevels = (data ?? []).map((x: any) => x.level);
    }
    const user = mapUser(profile, authUser.email ?? '');
    return {
      ...profile,
      id: user.id,
      email: user.email,
      profile_picture: user.profile_picture,
      date_joined: user.date_joined,
      student_id: student?.id ?? null,
      matric_number: student?.matric_number ?? null,
      department: student?.department ?? instructor?.department ?? null,
      level: student?.level ?? instructorLevels,
      instructor_id: instructor?.id ?? null,
      staff_id: instructor?.staff_id ?? null,
    };
  },
  async updateProfile(data: Record<string, any>) {
    const { authUser } = await currentProfile();
    const allowed: Record<string, any> = {};
    for (const key of ['first_name', 'last_name']) if (key in data) allowed[key] = data[key];
    if (Object.keys(allowed).length) allowed.updated_at = new Date().toISOString();
    if (Object.keys(allowed).length) {
      const { error } = await db().from('profiles').update(allowed).eq('id', authUser.id);
      throwIfError(error);
    }
    if (data.email && data.email !== authUser.email) {
      const { error } = await db().auth.updateUser({ email: data.email });
      throwIfError(error);
    }
    return authApi.getCurrentUser();
  },
  async updateProfilePicture(formData: FormData) {
    const file = formFile(formData, 'profile_picture');
    if (!file) throw new Error('Select an image before uploading.');
    const user = await currentAuthUser();
    const uploaded = await db().storage.from('profile-avatars').upload(`${user.id}/avatar-${Date.now()}`, file, { upsert: true, contentType: file.type });
    throwIfError(uploaded.error);
    const { data } = db().storage.from('profile-avatars').getPublicUrl(uploaded.data.path);
    const { error } = await db().from('profiles').update({ profile_picture_url: data.publicUrl }).eq('id', user.id);
    throwIfError(error);
    return authApi.getCurrentUser();
  },
  async updateStudent(data: Record<string, any>) {
    const user = await currentAuthUser();
    const update: Record<string, any> = {};
    if (data.department != null) update.department_id = Number(data.department);
    if (data.level != null) update.level_id = Number(data.level);
    if (data.matric_number != null) update.matric_number = data.matric_number;
    const { error } = await db().from('student_profiles').update(update).eq('user_id', user.id);
    throwIfError(error);
  },
  async updateInstructor(data: Record<string, any>) {
    const user = await currentAuthUser();
    const update: Record<string, any> = {};
    if (data.department != null) update.department_id = Number(data.department);
    if (data.staff_id != null) update.staff_id = data.staff_id;
    const { error } = await db().from('instructor_profiles').update(update).eq('user_id', user.id);
    throwIfError(error);
  },
  async deleteAccount() {
    const { error } = await db().functions.invoke('delete-account', { body: {} });
    throwIfError(error);
    await db().auth.signOut();
  },
  async makeAdmin(data: { username: string }) {
    const { error } = await db().functions.invoke('admin-user-management', { body: { action: 'make-admin', username: data.username } });
    throwIfError(error);
  },
  async getActiveUsers() {
    const { data, error } = await db().functions.invoke('admin-user-management', { body: { action: 'list-users' } });
    throwIfError(error);
    return (data?.users ?? []).map(mapProfileRecord);
  },
  async promoteToInstructor(userId: number) {
    const { error } = await db().functions.invoke('admin-user-management', { body: { action: 'promote-instructor', legacy_user_id: userId } });
    throwIfError(error);
  },
};

// ── Departments ───────────────────────────────────────────────────────────────
export const departmentApi = {
  async getAll(): Promise<Department[]> {
    try { const { data, error } = await db().from('departments').select('*').order('name'); throwIfError(error); const rows = data ?? []; await safeCache('departments', rows); return rows; }
    catch (error) { const cached = await safeCache<Department[]>('departments'); if (cached) return cached; throw error; }
  },
  async create(data: { name: string; faculty: string }) {
    const { data: row, error } = await db().from('departments').insert(data).select('*').single();
    throwIfError(error); return row as Department;
  },
  async getById(id: number) {
    const { data, error } = await db().from('departments').select('*').eq('id', id).single();
    throwIfError(error); return data as Department;
  },
  async update(id: number, data: Partial<{ name: string; faculty: string }>) {
    const { data: row, error } = await db().from('departments').update(data).eq('id', id).select('*').single();
    throwIfError(error); return row as Department;
  },
  async delete(id: number) { const { error } = await db().from('departments').delete().eq('id', id); throwIfError(error); },
};

// ── Levels ────────────────────────────────────────────────────────────────────
export const levelApi = {
  async getAll(): Promise<Level[]> { try { const { data, error } = await db().from('levels').select('*').order('name'); throwIfError(error); const rows = data ?? []; await safeCache('levels', rows); return rows; } catch (error) { const cached = await safeCache<Level[]>('levels'); if (cached) return cached; throw error; } },
  async create(data: { name: string }) { const { data: row, error } = await db().from('levels').insert(data).select('*').single(); throwIfError(error); return row as Level; },
  async getById(id: number) { const { data, error } = await db().from('levels').select('*').eq('id', id).single(); throwIfError(error); return data as Level; },
  async update(id: number, data: { name: string }) { const { data: row, error } = await db().from('levels').update(data).eq('id', id).select('*').single(); throwIfError(error); return row as Level; },
  async delete(id: number) { const { error } = await db().from('levels').delete().eq('id', id); throwIfError(error); },
};

// ── Enrolments and courses ────────────────────────────────────────────────────
export const enrollmentApi = {
  async getMyEnrollments(): Promise<Enrollment[]> {
    const user = await currentAuthUser();
    const key = `enrollments:${user.id}`;
    try {
      const { data, error } = await db().from('enrollments').select(`id,user_id,enrolled_at,course:courses(${COURSE_RELATION_SELECT})`).eq('user_id', user.id).order('enrolled_at', { ascending: false });
      throwIfError(error);
      const rows = (data ?? []).map((row: any) => ({ id: row.id, student: 0, course: mapCourse(row.course), enrolled_at: row.enrolled_at } as Enrollment));
      await safeCache(key, rows);
      return rows;
    } catch (error) {
      const cached = await safeCache<Enrollment[]>(key);
      if (cached) return cached;
      throw error;
    }
  },
  async getCount() { const rows = await enrollmentApi.getMyEnrollments(); return { count: rows.length }; },
};

export const courseApi = {
  async getById(courseId: number): Promise<Course> {
    const key = `course:${courseId}`;
    try { const { data, error } = await db().from('courses').select(COURSE_RELATION_SELECT).eq('id', courseId).single(); throwIfError(error); const course = mapCourse(data); await safeCache(key, course); return course; }
    catch (error) { const cached = await safeCache<Course>(key); if (cached) return cached; throw error; }
  },
  async getByLevelAndDepartment(levelId: number, deptId: number): Promise<Course[]> {
    const key = `courses:${levelId}:${deptId}`;
    try { const { data, error } = await db().from('courses').select(COURSE_RELATION_SELECT).eq('level_id', levelId).eq('department_id', deptId).order('code'); throwIfError(error); const rows = (data ?? []).map(mapCourse); await safeCache(key, rows); return rows; }
    catch (error) { const cached = await safeCache<Course[]>(key); if (cached) return cached; throw error; }
  },
  async create(data: { code: string; title: string; semester: string; level: number; department: number; instructor?: number }) {
    const { data: row, error } = await db().from('courses').insert({ code: data.code, title: data.title, semester: data.semester, level_id: data.level, department_id: data.department }).select(COURSE_RELATION_SELECT).single();
    throwIfError(error); return mapCourse(row);
  },
  async update(_levelId: number, _deptId: number, courseId: number, data: Partial<{ code: string; title: string; semester: string; instructor: number }>) {
    const update: Record<string, unknown> = {};
    if (data.code !== undefined) update.code = data.code;
    if (data.title !== undefined) update.title = data.title;
    if (data.semester !== undefined) update.semester = data.semester;
    if (data.instructor !== undefined) update.instructor_id = data.instructor;
    const { data: row, error } = await db().from('courses').update(update).eq('id', courseId).select(COURSE_RELATION_SELECT).single();
    throwIfError(error); return mapCourse(row);
  },
  async delete(_levelId: number, _deptId: number, courseId: number) { const { error } = await db().from('courses').delete().eq('id', courseId); throwIfError(error); },
  async enroll(courseId: number) {
    const user = await currentAuthUser();
    const { data, error } = await db().from('enrollments').insert({ user_id: user.id, course_id: courseId }).select(`id,enrolled_at,course:courses(${COURSE_RELATION_SELECT})`).single();
    throwIfError(error); return { id: data.id, student: 0, course: mapCourse(data.course), enrolled_at: data.enrolled_at } as Enrollment;
  },
  getMyEnrollments: () => enrollmentApi.getMyEnrollments(),
};

// ── Topics and completion ─────────────────────────────────────────────────────
export const topicApi = {
  async getByCourse(courseId: number): Promise<Topic[]> {
    const key = `topics:${courseId}`;
    try { const { data, error } = await db().from('topics').select('*').eq('course_id', courseId).order('sort_order'); throwIfError(error); const rows = (data ?? []).map(mapTopic); await safeCache(key, rows); return rows; }
    catch (error) { const cached = await safeCache<Topic[]>(key); if (cached) return cached; throw error; }
  },
  async getById(_courseId: number, topicId: number): Promise<Topic> {
    const key = `topic:${topicId}`;
    try { const { data, error } = await db().from('topics').select('*').eq('id', topicId).single(); throwIfError(error); const topic = mapTopic(data); await safeCache(key, topic); return topic; }
    catch (error) { const cached = await safeCache<Topic>(key); if (cached) return cached; throw error; }
  },
  async create(courseId: number, data: { name: string; description?: string; order?: number }) {
    const { data: row, error } = await db().from('topics').insert({ course_id: courseId, name: data.name, description: data.description ?? '', sort_order: data.order ?? 0 }).select('*').single();
    throwIfError(error); return mapTopic(row);
  },
  async update(_courseId: number, topicId: number, data: Partial<{ name: string; description: string; order: number }>) {
    const update: any = { ...data }; if ('order' in update) { update.sort_order = update.order; delete update.order; }
    const { data: row, error } = await db().from('topics').update(update).eq('id', topicId).select('*').single(); throwIfError(error); return mapTopic(row);
  },
  async delete(_courseId: number, topicId: number) { const { error } = await db().from('topics').delete().eq('id', topicId); throwIfError(error); },
  async markComplete(_courseId: number, topicId: number) {
    const user = await currentAuthUser();
    const key = `completed-topics:${user.id}:${_courseId}`;
    const cached = (await safeCache<number[]>(key)) ?? [];
    if (!cached.includes(topicId)) { cached.push(topicId); await safeCache(key, cached); }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const queueKey = `pending-topic-completions:${user.id}`;
      const pending = (await safeCache<number[]>(queueKey)) ?? [];
      if (!pending.includes(topicId)) { pending.push(topicId); await safeCache(queueKey, pending); }
      return { message: 'Completion saved on this device and will synchronise when you reconnect.' };
    }
    const { error } = await db().from('topic_completions').upsert({ user_id: user.id, topic_id: topicId }, { onConflict: 'user_id,topic_id' });
    throwIfError(error); return { message: 'Topic marked as complete.' };
  },
  async getCompleted(courseId: number) {
    const user = await currentAuthUser(); const key = `completed-topics:${user.id}:${courseId}`;
    try {
      const { data, error } = await db().from('topic_completions').select('topic_id,topic:topics!inner(course_id)').eq('user_id', user.id).eq('topic.course_id', courseId);
      throwIfError(error);
      const ids = (data ?? []).map((x: any) => Number(x.topic_id)); await safeCache(key, ids);
      return { completed_topic_ids: ids };
    } catch (error) {
      const cached = await safeCache<number[]>(key); if (cached) return { completed_topic_ids: cached };
      throw error;
    }
  },
};

// ── Lecture notes and media resources ─────────────────────────────────────────
export const lectureNoteApi = {
  async getByTopic(topicId: number): Promise<LectureNote> {
    const key = `lecture-note:${topicId}`;
    try {
      const { data, error } = await db().from('lecture_notes').select('*').eq('topic_id', topicId).single(); throwIfError(error);
      const pdf = data.pdf_path ? db().storage.from('lecture-files').getPublicUrl(data.pdf_path).data.publicUrl : null;
      const note = { ...data, id: Number(data.id), topic: Number(data.topic_id), pdf_file: pdf } as LectureNote; await safeCache(key, note);
      if (pdf) await cacheRemoteAsset(pdf, `asset:lecture-pdf:${topicId}`);
      return note;
    } catch (error) {
      const cached = await safeCache<LectureNote>(key);
      if (cached) return { ...cached, pdf_file: await resolveAssetForCurrentConnection(cached.pdf_file, `asset:lecture-pdf:${topicId}`) };
      throw error;
    }
  },
  async create(topicId: number, formData: FormData) { return saveLectureNote(topicId, formData, false); },
  async update(topicId: number, formData: FormData) { return saveLectureNote(topicId, formData, true); },
  async delete(topicId: number) {
    const { data } = await db().from('lecture_notes').select('pdf_path').eq('topic_id', topicId).maybeSingle();
    const { error } = await db().from('lecture_notes').delete().eq('topic_id', topicId); throwIfError(error);
    if (data?.pdf_path) await db().storage.from('lecture-files').remove([data.pdf_path]);
  },
};

async function saveLectureNote(topicId: number, formData: FormData, update: boolean): Promise<LectureNote> {
  const user = await currentAuthUser();
  const content = String(formData.get('content') ?? '');
  const file = formFile(formData, 'pdf_file') ?? formFile(formData, 'file');
  let pdf_path: string | null | undefined;
  if (file) pdf_path = (await uploadPublicFile('lecture-files', file, `topics/${topicId}`)).path;
  const values: any = { topic_id: topicId, content, updated_by: user.id };
  if (pdf_path !== undefined) values.pdf_path = pdf_path;
  if (!update) values.created_by = user.id;
  const { data, error } = await db().from('lecture_notes').upsert(values, { onConflict: 'topic_id' }).select('*').single();
  throwIfError(error);
  const pdf = data.pdf_path ? db().storage.from('lecture-files').getPublicUrl(data.pdf_path).data.publicUrl : null;
  return { ...data, id: Number(data.id), topic: Number(data.topic_id), pdf_file: pdf } as LectureNote;
}

export const mediaResourceApi = {
  async getByTopic(topicId: number): Promise<MediaResource[]> {
    const key = `media-resources:${topicId}`;
    try {
      const { data, error } = await db().from('media_resources').select('*').eq('topic_id', topicId).order('created_at'); throwIfError(error);
      const rows = (data ?? []).map((row: any) => ({ ...row, topic: Number(row.topic_id), file: row.file_path ? db().storage.from('media-resources').getPublicUrl(row.file_path).data.publicUrl : null }));
      await safeCache(key, rows); await Promise.all(rows.map((row: any) => row.file ? cacheRemoteAsset(row.file, `asset:media:${row.id}`) : Promise.resolve())); return rows;
    } catch (error) {
      const cached = await safeCache<MediaResource[]>(key);
      if (cached) return Promise.all(cached.map(async (row: any) => ({ ...row, file: await resolveAssetForCurrentConnection(row.file, `asset:media:${row.id}`) })));
      throw error;
    }
  },
  async create(topicId: number, formData: FormData) { return saveMediaResource(topicId, 0, formData, false); },
  async update(topicId: number, resourceId: number, formData: FormData) { return saveMediaResource(topicId, resourceId, formData, true); },
  async delete(topicId: number, resourceId: number) {
    const { data } = await db().from('media_resources').select('file_path').eq('id', resourceId).eq('topic_id', topicId).maybeSingle();
    const { error } = await db().from('media_resources').delete().eq('id', resourceId).eq('topic_id', topicId); throwIfError(error);
    if (data?.file_path) await db().storage.from('media-resources').remove([data.file_path]);
  },
};

async function saveMediaResource(topicId: number, resourceId: number, formData: FormData, update: boolean): Promise<MediaResource> {
  const user = await currentAuthUser();
  const file = formFile(formData, 'file');
  const values: any = {
    topic_id: topicId, media_type: String(formData.get('media_type') ?? 'video_link'),
    title: String(formData.get('title') ?? ''), url: String(formData.get('url') ?? '') || null,
    uploaded_by: user.id,
  };
  if (file) values.file_path = (await uploadPublicFile('media-resources', file, `topics/${topicId}`)).path;
  let query = update ? db().from('media_resources').update(values).eq('id', resourceId).eq('topic_id', topicId) : db().from('media_resources').insert(values);
  const { data, error } = await query.select('*').single(); throwIfError(error);
  return { ...data, topic: Number(data.topic_id), file: data.file_path ? db().storage.from('media-resources').getPublicUrl(data.file_path).data.publicUrl : null } as MediaResource;
}

// ── Instructor examinations ──────────────────────────────────────────────────
export const examApi = {
  async getByCourse(courseId: number): Promise<Exam[]> { const { data, error } = await db().from('exams').select('*').eq('course_id', courseId).order('created_at'); throwIfError(error); return (data ?? []).map(mapExam); },
  async getById(courseId: number, examId: number): Promise<Exam> { const { data, error } = await db().from('exams').select('*').eq('course_id', courseId).eq('id', examId).single(); throwIfError(error); return mapExam(data); },
  async getMyExamCount() { const { count, error } = await db().from('exams').select('id', { count: 'exact', head: true }); throwIfError(error); return { count: count ?? 0 }; },
  async create(_levelId: number, _deptId: number, courseId: number, data: { title: string; exam_type: string; duration_mins: number; total_marks: number }) {
    const user = await currentAuthUser();
    const { data: instructor } = await db().from('instructor_profiles').select('id').eq('user_id', user.id).maybeSingle();
    const { data: row, error } = await db().from('exams').insert({ ...data, course_id: courseId, instructor_id: instructor?.id ?? null }).select('*').single(); throwIfError(error); return mapExam(row);
  },
  async update(courseId: number, examId: number, data: Partial<{ title: string; exam_type: string; duration_mins: number; total_marks: number }>) { const { data: row, error } = await db().from('exams').update(data).eq('id', examId).eq('course_id', courseId).select('*').single(); throwIfError(error); return mapExam(row); },
  async delete(courseId: number, examId: number) { const { error } = await db().from('exams').delete().eq('id', examId).eq('course_id', courseId); throwIfError(error); },
};

export const questionApi = {
  async getByExam(_courseId: number, examId: number): Promise<Question[]> {
    const { data, error } = await db().from('exam_questions').select('*, options:exam_options(*)').eq('exam_id', examId).order('sort_order'); throwIfError(error); return (data ?? []).map(mapQuestion);
  },
  async getById(_courseId: number, _examId: number, questionId: number) { const { data, error } = await db().from('exam_questions').select('*,options:exam_options(*)').eq('id', questionId).single(); throwIfError(error); return mapQuestion(data); },
  async create(_courseId: number, examId: number, data: { question_text: string; question_type: string; mark: number; order?: number }) {
    const { data: row, error } = await db().from('exam_questions').insert({ exam_id: examId, question_text: data.question_text, question_type: data.question_type, mark: data.mark, sort_order: data.order ?? 0 }).select('*').single(); throwIfError(error); return mapQuestion(row);
  },
  async update(_courseId: number, _examId: number, questionId: number, data: Partial<{ question_text: string; question_type: string; mark: number }>) { const { data: row, error } = await db().from('exam_questions').update(data).eq('id', questionId).select('*').single(); throwIfError(error); return mapQuestion(row); },
  async delete(_courseId: number, _examId: number, questionId: number) { const { error } = await db().from('exam_questions').delete().eq('id', questionId); throwIfError(error); },
};

export const optionApi = {
  async getByQuestion(_courseId: number, _examId: number, questionId: number): Promise<Option[]> {
    const { data, error } = await db().functions.invoke('manage-exam-options', { body: { action: 'list', question_id: questionId } }); throwIfError(error);
    return (data?.options ?? []) as Option[];
  },
  async create(_courseId: number, _examId: number, questionId: number, data: { option_value: string; is_answer: boolean }) {
    const { data: result, error } = await db().functions.invoke('manage-exam-options', { body: { action: 'create', question_id: questionId, option_value: data.option_value, is_answer: data.is_answer } }); throwIfError(error); return result.option as Option;
  },
  async getById(_courseId: number, _examId: number, questionId: number, optionId: number) { const { data, error } = await db().functions.invoke('manage-exam-options', { body: { action: 'list', question_id: questionId } }); throwIfError(error); const option = (data?.options ?? []).find((row: any) => Number(row.id) === optionId); if (!option) throw new Error('Option not found.'); return option as Option; },
  async update(_courseId: number, _examId: number, questionId: number, optionId: number, data: Partial<{ option_value: string; is_answer: boolean }>) {
    const { data: result, error } = await db().functions.invoke('manage-exam-options', { body: { action: 'update', question_id: questionId, option_id: optionId, ...data } }); throwIfError(error); return result.option as Option;
  },
  async delete(_courseId: number, _examId: number, questionId: number, optionId: number) { const { error } = await db().functions.invoke('manage-exam-options', { body: { action: 'delete', question_id: questionId, option_id: optionId } }); throwIfError(error); },
};

// ── Secure examination attempts; grading and timing happen server-side ────────
export const attemptApi = {
  async startExam(courseId: number, examId: number): Promise<Attempt> {
    const { data, error } = await db().functions.invoke('start-exam', { body: { course_id: courseId, exam_id: examId } }); throwIfError(error); return data.attempt as Attempt;
  },
  async getExamQuestions(courseId: number, examId: number): Promise<Question[]> { return questionApi.getByExam(courseId, examId); },
  async submitExam(courseId: number, examId: number, data: { answers: Array<{ question: number; option: number }> }) {
    const { data: result, error } = await db().functions.invoke('submit-exam', { body: { course_id: courseId, exam_id: examId, answers: data.answers } }); throwIfError(error); return result as { message: string; score: number; average_score: number };
  },
  async getResults(courseId: number, examId: number): Promise<ExamResultRow[]> {
    const { data, error } = await db().functions.invoke('get-exam-results', { body: { course_id: courseId, exam_id: examId } }); throwIfError(error); return (data?.results ?? []) as ExamResultRow[];
  },
  async getAttemptsByCourse(courseId: number): Promise<ExamResultRow[]> {
    const user = await currentAuthUser();
    const { data, error } = await db().from('exam_attempts').select('*,exam:exams!inner(course_id,title,exam_type,total_marks)').eq('student_id', user.id).eq('exam.course_id', courseId).eq('is_submitted', true).order('submitted_at', { ascending: false });
    throwIfError(error);
    return (data ?? []).map((row: any) => ({ question: row.exam.title, selected_option: `${row.score}`, is_correct: true, correct_answer: `${row.exam.total_marks}` }));
  },
};

// ── Forum ─────────────────────────────────────────────────────────────────────
async function mapForumPost(row: any): Promise<ForumPost> {
  const { data: profile } = await db().from('profiles').select('id,legacy_id,username,first_name,last_name,role,profile_picture_url,created_at').eq('id', row.user_id).maybeSingle();
  const course = row.course ?? (await courseApi.getById(Number(row.course_id)));
  return { id: Number(row.id), title: row.title, body: row.body, user: profile ? mapProfileRecord(profile) : ({ id: 0, username: 'User', first_name: '', last_name: '', email: '', role: 'student' } as User), course: mapCourse(course), created_at: row.created_at };
}
export const forumApi = {
  subscribeToQuestions(courseId: number, onChange: () => void) {
    const channel = db().channel(`forum-course-${courseId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'forum_posts', filter: `course_id=eq.${courseId}` }, onChange)
      .subscribe();
    return () => { void db().removeChannel(channel); };
  },
  subscribeToReplies(postId: number, onChange: () => void) {
    const channel = db().channel(`forum-post-${postId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'forum_replies', filter: `post_id=eq.${postId}` }, onChange)
      .subscribe();
    return () => { void db().removeChannel(channel); };
  },
  async getQuestions(courseId: number): Promise<ForumPost[]> { const { data, error } = await db().from('forum_posts').select('*,course:courses(*,level:levels(*),department:departments(*))').eq('course_id', courseId).order('created_at', { ascending: false }); throwIfError(error); return Promise.all((data ?? []).map(mapForumPost)); },
  async createQuestion(courseId: number, data: { title: string; body: string }) { const user = await currentAuthUser(); const { data: row, error } = await db().from('forum_posts').insert({ user_id: user.id, course_id: courseId, ...data }).select('*').single(); throwIfError(error); return mapForumPost(row); },
  async getQuestion(courseId: number, postId: number) { const { data, error } = await db().from('forum_posts').select('*,course:courses(*,level:levels(*),department:departments(*))').eq('course_id', courseId).eq('id', postId).single(); throwIfError(error); return mapForumPost(data); },
  async updateQuestion(courseId: number, postId: number, data: Partial<{ title: string; body: string }>) { const { data: row, error } = await db().from('forum_posts').update(data).eq('course_id', courseId).eq('id', postId).select('*').single(); throwIfError(error); return mapForumPost(row); },
  async deleteQuestion(courseId: number, postId: number) { const { error } = await db().from('forum_posts').delete().eq('course_id', courseId).eq('id', postId); throwIfError(error); },
  async getAnswers(postId: number): Promise<ForumReply[]> { const { data, error } = await db().from('forum_replies').select('*').eq('post_id', postId).order('created_at'); throwIfError(error); return Promise.all((data ?? []).map(async (r: any) => { const { data: p } = await db().from('profiles').select('id,legacy_id,username,first_name,last_name,role,profile_picture_url,created_at').eq('id', r.user_id).maybeSingle(); return { id: Number(r.id), answer: r.answer, user: p ? mapProfileRecord(p) : ({} as User), created_at: r.created_at }; })); },
  async createAnswer(postId: number, data: { answer: string }) { const user = await currentAuthUser(); const { data: row, error } = await db().from('forum_replies').insert({ post_id: postId, user_id: user.id, answer: data.answer }).select('*').single(); throwIfError(error); const { data: p } = await db().from('profiles').select('id,legacy_id,username,first_name,last_name,role,profile_picture_url,created_at').eq('id', user.id).single(); return { id: Number(row.id), answer: row.answer, user: mapProfileRecord(p), created_at: row.created_at } as ForumReply; },
  async getAnswer(postId: number, answerId: number) { const rows = await forumApi.getAnswers(postId); const row = rows.find((r) => r.id === answerId); if (!row) throw new Error('Reply not found.'); return row; },
  async updateAnswer(postId: number, answerId: number, data: { answer: string }) { const { data: row, error } = await db().from('forum_replies').update({ answer: data.answer }).eq('post_id', postId).eq('id', answerId).select('*').single(); throwIfError(error); const { data: p } = await db().from('profiles').select('id,legacy_id,username,first_name,last_name,role,profile_picture_url,created_at').eq('id', row.user_id).single(); return { id: Number(row.id), answer: row.answer, user: mapProfileRecord(p), created_at: row.created_at } as ForumReply; },
  async deleteAnswer(postId: number, answerId: number) { const { error } = await db().from('forum_replies').delete().eq('post_id', postId).eq('id', answerId); throwIfError(error); },
};

/// ── Practice question bank ────────────────────────────────────────────────────
// Answers are never sent to the browser. Marking happens only on the server
// (submit-practice), so self-assessment can be submitted only while online.
export const selfAssessmentApi = {
  async getQuestions(courseId: number): Promise<SAQuestion[]> {
    const key = `practice-questions:${courseId}`;
    try {
      const { data, error } = await db().functions.invoke('get-practice-bundle', { body: { course_id: courseId } }); throwIfError(error);
      const rows = (data?.questions ?? []) as SAQuestion[];
      await safeCache(key, rows);
      return rows;
    } catch (error) {
      const cached = await safeCache<SAQuestion[]>(key);
      if (cached) return cached;
      throw error;
    }
  },
  async submit(courseId: number, answers: Record<number, number>): Promise<SAResult> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw offlineUnavailable('Self-assessment is marked on the server, so it cannot be submitted offline.');
    }
    const { data, error } = await db().functions.invoke('submit-practice', { body: { course_id: courseId, answers } });
    throwIfError(error);
    return data as SAResult;
  },
  async syncPending(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const session = await supabase?.auth.getSession(); const userId = session?.data.session?.user.id;
    if (!userId) return;

    // Clears any submissions queued by earlier versions of the app; they are sent to the server to be marked.
    const key = `pending-practice:${userId}`;
    const pending = (await safeCache<any[]>(key)) ?? [];
    const remaining = [] as any[];
    for (const record of pending) {
      const { error } = await db().functions.invoke('submit-practice', { body: { course_id: record.course_id, answers: record.answers } });
      if (error) remaining.push(record);
    }
    await safeCache(key, remaining);

    const completionKey = `pending-topic-completions:${userId}`;
    const completionIds = (await safeCache<number[]>(completionKey)) ?? [];
    const unsynced: number[] = [];
    for (const topicId of completionIds) {
      const { error } = await db().from('topic_completions').upsert({ user_id: userId, topic_id: topicId }, { onConflict: 'user_id,topic_id' });
      if (error) unsynced.push(topicId);
    }
    await safeCache(completionKey, unsynced);
  },
};

if (typeof window !== 'undefined') window.addEventListener('online', () => { void selfAssessmentApi.syncPending().catch(() => undefined); });

// ── Graded work: formal exams and self-assessments, as percentages ──────────
type GradedItem = {
  course_id: number;
  course: any;
  course_title: string;
  title: string;
  exam_type: string;
  exam_id?: number;
  score: number;
  total: number;
  pct: number;
  submitted_at: string | null;
};

async function loadGradedItems(userId: string): Promise<GradedItem[]> {
  const [{ data: exams, error: examError }, { data: practice, error: practiceError }] = await Promise.all([
    db().from('exam_attempts')
      .select('id,score,submitted_at,exam_id,exam:exams!inner(id,title,exam_type,total_marks,course_id,course:courses(*,level:levels(*),department:departments(*)))')
      .eq('student_id', userId)
      .eq('is_submitted', true)
      .order('submitted_at', { ascending: false }),
    db().from('self_assessment_attempts')
      .select('id,score,total,completed_at,course_id,course:courses(*,level:levels(*),department:departments(*))')
      .eq('student_id', userId)
      .order('completed_at', { ascending: false }),
  ]);
  throwIfError(examError);
  throwIfError(practiceError);

  const formal: GradedItem[] = (exams ?? []).map((row: any) => {
    const total = Number(row.exam.total_marks ?? 0);
    const score = Number(row.score ?? 0);
    return {
      course_id: Number(row.exam.course_id),
      course: row.exam.course,
      course_title: row.exam.course?.title ?? '',
      title: row.exam.title,
      exam_type: row.exam.exam_type,
      exam_id: Number(row.exam.id),
      score,
      total,
      pct: total > 0 ? (score / total) * 100 : 0,
      submitted_at: row.submitted_at,
    };
  });

  const selfAssessments: GradedItem[] = (practice ?? []).map((row: any) => {
    const total = Number(row.total ?? 0);
    const score = Number(row.score ?? 0);
    return {
      course_id: Number(row.course_id),
      course: row.course,
      course_title: row.course?.title ?? '',
      title: 'Self-assessment',
      exam_type: 'self_assessment',
      score,
      total,
      pct: total > 0 ? (score / total) * 100 : 0,
      submitted_at: row.completed_at,
    };
  });

  return [...formal, ...selfAssessments].sort((a, b) =>
    (b.submitted_at ?? '').localeCompare(a.submitted_at ?? ''),
  );
}

// ── Analytics ─────────────────────────────────────────────────────────────────
// Instructor and admin view: attempts visible to them under row-level security (unchanged behaviour).
async function staffDashboardSummary() {
  const [enrolments, performance, progress, results] = await Promise.all([
    enrollmentApi.getMyEnrollments(),
    analyticsApi.getPerformance(),
    analyticsApi.getProgress(),
    db().from('exam_attempts').select('score,submitted_at,exam:exams(title,exam_type,total_marks,course:courses(title))').eq('is_submitted', true).order('submitted_at', { ascending: false }).limit(8),
  ]);
  throwIfError(results.error);
  const attempts = results.data ?? [];
  const scores = performance.map((p) => p.average_score);
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  return {
    enrolled: enrolments.length,
    avg_score: Math.round(average * 100) / 100,
    progress: progress.length ? Math.round(progress.reduce((sum, item) => sum + item.progress_percentage, 0) / progress.length) : 0,
    exams_done: attempts.length,
    recent_activity: attempts.map((r: any) => ({ exam_title: r.exam.title, course_title: r.exam.course.title, score: Number(r.score), total_marks: r.exam.total_marks, submitted_at: r.submitted_at, exam_type: r.exam.exam_type })),
  };
}

export const analyticsApi = {
  async getPerformance(): Promise<Performance[]> {
    const user = await currentAuthUser(); const cacheKey = `performance:${user.id}`;
    try {
      const items = await loadGradedItems(user.id);
      const grouped = new Map<number, GradedItem[]>();
      for (const item of items) {
        const list = grouped.get(item.course_id) ?? [];
        list.push(item);
        grouped.set(item.course_id, list);
      }
      const rows = Array.from(grouped.values()).map((list) => {
        const pcts = list.map((i) => i.pct);
        return {
          id: list[0].course_id,
          student: 0,
          course: mapCourse(list[0].course),
          average_score: pcts.reduce((a, b) => a + b, 0) / pcts.length,
          best_score: Math.max(...pcts),
          total_attempts: list.length,
          last_attempt_date: list.map((i) => i.submitted_at).filter(Boolean).sort().slice(-1)[0] ?? null,
        } as Performance;
      });
      await safeCache(cacheKey, rows);
      return rows;
    } catch (error) {
      const cached = await safeCache<Performance[]>(cacheKey);
      if (cached) return cached;
      throw error;
    }
  },
  async getProgress(): Promise<Progress[]> {
    const user = await currentAuthUser(); const cacheKey = `progress:${user.id}`;
    try {
    const [{ data: enrolled, error: enrolError }, { data: completed, error: completeError }, { data: topics, error: topicError }] = await Promise.all([
      db().from('enrollments').select(`course:courses(${COURSE_RELATION_SELECT})`).eq('user_id', user.id),
      db().from('topic_completions').select('topic_id,topic:topics!inner(course_id)').eq('user_id', user.id),
      db().from('topics').select('id,course_id'),
    ]);
    throwIfError(enrolError); throwIfError(completeError); throwIfError(topicError);
    const rows = (enrolled ?? []).map((item: any) => {
      const course = item.course;
      const total = (topics ?? []).filter((x: any) => Number(x.course_id) === Number(course.id)).length;
      const done = (completed ?? []).filter((x: any) => Number(x.topic.course_id) === Number(course.id)).length;
      return { id: Number(course.id), course: mapCourse(course), completed_topics: done, total_topics: total, progress_percentage: total ? Math.round(done / total * 100) : 0 } as Progress;
    });
    await safeCache(cacheKey, rows); return rows;
    } catch (error) { const cached = await safeCache<Progress[]>(cacheKey); if (cached) return cached; throw error; }
  },
  async getDashboardSummary() {
    const user = await currentAuthUser(); const cacheKey = `dashboard-summary:${user.id}`;
    try {
      const { profile } = await currentProfile();
      if (profile.role !== 'student') return staffDashboardSummary();

      const [enrolments, progress, items] = await Promise.all([
        enrollmentApi.getMyEnrollments(),
        analyticsApi.getProgress(),
        loadGradedItems(user.id),
      ]);

      const average = items.length ? items.reduce((sum, i) => sum + i.pct, 0) / items.length : 0;

      // Average per course, across every graded item (formal exams and self-assessments).
      const perCourse = new Map<string, { total: number; count: number }>();
      for (const item of items) {
        const entry = perCourse.get(item.course_title) ?? { total: 0, count: 0 };
        entry.total += item.pct;
        entry.count += 1;
        perCourse.set(item.course_title, entry);
      }
      const course_performance = Array.from(perCourse.entries())
        .map(([name, v]) => ({ name, pct: v.total / v.count }))
        .sort((a, b) => b.pct - a.pct);

      const summary = {
        enrolled: enrolments.length,
        avg_score: Math.round(average * 100) / 100,
        progress: progress.length ? Math.round(progress.reduce((sum, item) => sum + item.progress_percentage, 0) / progress.length) : 0,
        exams_done: items.filter((i) => i.exam_type !== 'self_assessment').length,
        recent_activity: items.slice(0, 8).map((i) => ({
          exam_title: i.title,
          course_title: i.course_title,
          score: i.score,
          total_marks: i.total,
          submitted_at: i.submitted_at,
          exam_type: i.exam_type,
          course_id: i.course_id,
          exam_id: i.exam_id,
        })),
        course_performance,
        published_count: await assessmentResultsApi.countPublished(),
      };
      await safeCache(cacheKey, summary);
      return summary;
    } catch (error) {
      const cached = await safeCache<any>(cacheKey);
      if (cached) return cached;
      throw error;
    }
  },
};

// ── Assessments: my results, published assessments, takers and manual scoring ──
export const assessmentResultsApi = {
  // The signed-in user's own submitted assessments (self-assessments are not included), newest first.
  async getMyResults() {
    const user = await currentAuthUser();
    const { data, error } = await db()
      .from('exam_attempts')
      .select('id,score,has_pending,submitted_at,exam:exams!inner(id,title,total_marks,course_id,course:courses(id,title))')
      .eq('student_id', user.id)
      .eq('is_submitted', true)
      .order('submitted_at', { ascending: false });
    throwIfError(error);
    return (data ?? []).map((row: any) => ({
      attempt_id: Number(row.id),
      exam_id: Number(row.exam.id),
      course_id: Number(row.exam.course_id),
      exam_title: row.exam.title,
      course_title: row.exam.course?.title ?? '',
      score: Number(row.score),
      total: Number(row.exam.total_marks),
      has_pending: Boolean(row.has_pending),
      submitted_at: row.submitted_at as string,
    }));
  },

  // Assessments the signed-in user published, with the number of takers and a results overview.
  // The overview uses graded attempts only, so pending essays do not distort it.
  async getPublished() {
    const user = await currentAuthUser();
    const { data: exams, error } = await db()
      .from('exams')
      .select('id,title,total_marks,created_at,course_id,course:courses(id,title)')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false });
    throwIfError(error);
    const examRows = exams ?? [];
    if (!examRows.length) return [];

    const { data: attempts, error: attemptError } = await db()
      .from('exam_attempts')
      .select('exam_id,score,has_pending')
      .in('exam_id', examRows.map((e: any) => Number(e.id)))
      .eq('is_submitted', true);
    throwIfError(attemptError);

    return examRows.map((e: any) => {
      const mine = (attempts ?? []).filter((a: any) => Number(a.exam_id) === Number(e.id));
      const total = Number(e.total_marks) || 0;
      const graded = mine
        .filter((a: any) => !a.has_pending)
        .map((a: any) => (total > 0 ? (Number(a.score) / total) * 100 : 0));
      return {
        exam_id: Number(e.id),
        course_id: Number(e.course_id),
        exam_title: e.title as string,
        course_title: e.course?.title ?? '',
        total,
        takers: mine.length,
        pending: mine.filter((a: any) => a.has_pending).length,
        average: graded.length ? graded.reduce((x: number, y: number) => x + y, 0) / graded.length : null,
        highest: graded.length ? Math.max(...graded) : null,
        lowest: graded.length ? Math.min(...graded) : null,
      };
    });
  },

  async countPublished(): Promise<number> {
    const user = await currentAuthUser();
    const { count, error } = await db()
      .from('exams')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', user.id);
    throwIfError(error);
    return count ?? 0;
  },

  // Every submitted attempt for an assessment, with each answer. Creator or admin only.
  async getTakers(examId: number): Promise<{ title: string; total_marks: number; takers: any[] }> {
    const { data, error } = await db().functions.invoke('get-exam-results', { body: { exam_id: examId } });
    throwIfError(error);
    return data as { title: string; total_marks: number; takers: any[] };
  },

  // Scores one paragraph, essay or theory answer. The database checks the caller owns the assessment
  // and that the score is within the question's marks.
  async gradeAnswer(answerId: number, score: number): Promise<void> {
    const { error } = await db().rpc('grade_manual_answer', { p_answer_id: answerId, p_score: score });
    throwIfError(error);
  },
};

// ── Assessment builder ──────────────────────────────────────────────────────────
async function invokeWithMessage(name: string, body: unknown): Promise<any> {
  const { data, error } = await db().functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    try {
      const ctx: any = (error as any).context;
      if (ctx && typeof ctx.json === 'function') {
        const json = await ctx.json();
        if (json?.error) message = json.error;
      }
    } catch { /* keep the generic message */ }
    throw new Error(message || 'Request failed');
  }
  return data;
}

export const assessmentBuilderApi = {
  async listCourses(): Promise<{ id: number; code: string; title: string }[]> {
    const { data, error } = await db().from('courses').select('id,code,title').order('code');
    throwIfError(error);
    return (data ?? []).map((c: any) => ({ id: Number(c.id), code: c.code, title: c.title }));
  },
  async create(payload: { course_id: number; title: string; duration_mins: number; questions: any[] }): Promise<number> {
    const data = await invokeWithMessage('create-assessment', payload);
    return Number(data.exam_id);
  },
};

// ── Course catalogue: every course, and removing an enrolment ──────────────────
export const courseCatalogApi = {
  async getAll(): Promise<Course[]> {
    const { data, error } = await db().from('courses').select(COURSE_RELATION_SELECT).order('code');
    throwIfError(error);
    return (data ?? []).map(mapCourse);
  },
  async unenroll(courseId: number): Promise<void> {
    const user = await currentAuthUser();
    const { error } = await db().from('enrollments').delete().eq('user_id', user.id).eq('course_id', courseId);
    throwIfError(error);
  },
};
// ── Instructor dashboard and course roster ───────────────────────────────────
export const instructorApi = {
  async getMyAssignments() {
    const user = await currentAuthUser();
    const { data: instructor, error: instructorError } = await db().from('instructor_profiles').select('id').eq('user_id', user.id).single(); throwIfError(instructorError);
    const { data, error } = await db().from('instructor_courses').select(`course:courses(${COURSE_RELATION_SELECT})`).eq('instructor_id', instructor.id); throwIfError(error);
    return (data ?? []).map((row: any) => mapCourse(row.course));
  },
  async assignCourse(courseId: number) {
    const user = await currentAuthUser();
    const { data: inst, error: ie } = await db().from('instructor_profiles').select('id').eq('user_id', user.id).single(); throwIfError(ie);
    const { error } = await db().from('instructor_courses').upsert({ instructor_id: inst.id, course_id: courseId }, { onConflict: 'instructor_id,course_id' }); throwIfError(error);
    const { error: courseError } = await db().from('courses').update({ instructor_id: inst.id }).eq('id', courseId); throwIfError(courseError);
  },
  async unassignCourse(courseId: number) {
    const user = await currentAuthUser();
    const { data: inst, error: ie } = await db().from('instructor_profiles').select('id').eq('user_id', user.id).single(); throwIfError(ie);
    const { data: course, error: courseReadError } = await db().from('courses').select('instructor_id').eq('id', courseId).single(); throwIfError(courseReadError);
    if (Number(course?.instructor_id) === Number(inst.id)) {
      const { error: clearError } = await db().from('courses').update({ instructor_id: null }).eq('id', courseId); throwIfError(clearError);
    }
    const { error } = await db().from('instructor_courses').delete().eq('instructor_id', inst.id).eq('course_id', courseId); throwIfError(error);
  },
  async getEnrolledStudents(courseId: number) {
    const { data: enrolments, error } = await db().from('enrollments').select('user_id').eq('course_id', courseId);
    throwIfError(error);
    const userIds = (enrolments ?? []).map((row: any) => row.user_id);
    if (!userIds.length) return { students: [] };
    const [{ data: profiles, error: profileError }, { data: students, error: studentError }] = await Promise.all([
      db().from('profiles').select('id,legacy_id,first_name,last_name,username').in('id', userIds),
      db().from('student_profiles').select('user_id,matric_number,department:departments(name),level:levels(name)').in('user_id', userIds),
    ]);
    throwIfError(profileError); throwIfError(studentError);
    const profileMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    const studentMap = new Map((students ?? []).map((p: any) => [p.user_id, p]));
    return { students: userIds.map((id: string) => {
      const profile: any = profileMap.get(id); const academic: any = studentMap.get(id);
      return { student_id: Number(profile?.legacy_id ?? 0), full_name: `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim() || profile?.username || 'Student', matric_number: academic?.matric_number ?? '', level: academic?.level?.name ?? '', department: academic?.department?.name ?? '' };
    }) };
  },
  async getDashboard() {
    const courses = await instructorApi.getMyAssignments();
    const rows = await Promise.all(courses.map(async (course) => {
      const { data: enrolled, error } = await db().from('enrollments').select('user_id').eq('course_id', course.id); throwIfError(error);
      return { course_id: course.id, course_code: course.code, course_title: course.title, semester: course.semester, level: course.level?.name ?? '', department: course.department?.name ?? '', enrolled_count: enrolled?.length ?? 0, _students: (enrolled ?? []).map((x: any) => x.user_id) };
    }));
    const uniqueStudents = new Set(rows.flatMap((r: any) => r._students));
    return { total_enrolled_students: uniqueStudents.size, total_assigned_courses: courses.length, courses: rows.map(({ _students, ...row }: any) => row) };
  },
};

// Default export preserves the previous import style used by a few components.
const api = {
  auth: authApi, departments: departmentApi, levels: levelApi, enrollments: enrollmentApi,
  courses: courseApi, topics: topicApi, lectureNotes: lectureNoteApi, mediaResources: mediaResourceApi,
  exams: examApi, questions: questionApi, options: optionApi, attempts: attemptApi,
  forum: forumApi, selfAssessment: selfAssessmentApi, analytics: analyticsApi, instructor: instructorApi,
  getToken, getUserData, clearToken, setTokens, setUserData, refreshAccessToken,
};
export default api;
