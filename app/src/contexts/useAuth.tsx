// AESAStudy authentication context backed by Supabase Auth.
// The existing UI-facing context contract is retained for the current pages.

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User, UserRole, Student, Instructor } from '@/types';
import { authApi, clearToken, setUserData, selfAssessmentApi } from '@/api/client';
import { supabase } from '@/lib/supabase';
import { getOfflineRecord, saveOfflineRecord } from '@/lib/offlineStore';
import { toast } from 'sonner';

export interface AuthContextType {
  user: User | null;
  studentProfile: Student | null;
  instructorProfile: Instructor | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isStudent: boolean;
  isInstructor: boolean;
  isAdmin: boolean;
  login: (username: string, password: string) => Promise<User>;
  registerStudent: (data: any) => Promise<void>;
  registerInstructor: (data: any) => Promise<void>;
  registerAdmin: (data: any) => Promise<void>;
  logout: () => void;
  updateProfile: (data: Record<string, any> | FormData) => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (role: UserRole | UserRole[]) => boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
};

function normaliseProfile(profile: any): {
  user: User;
  studentProfile: Student | null;
  instructorProfile: Instructor | null;
} {
  const role = (profile?.role ?? 'student') as UserRole;
  const user: User = {
    id: Number(profile.id),
    username: profile.username ?? '',
    first_name: profile.first_name ?? '',
    last_name: profile.last_name ?? '',
    email: profile.email ?? '',
    role,
    profile_picture: profile.profile_picture ?? null,
    date_joined: profile.date_joined ?? null,
    is_staff: role === 'admin' || role === 'instructor',
  };

  const studentProfile: Student | null = role === 'student' && profile.student_id != null
    ? {
        id: Number(profile.student_id), user,
        department: profile.department ?? null,
        level: profile.level ?? null,
        matric_number: profile.matric_number ?? '',
      } as Student
    : null;

  const instructorProfile: Instructor | null = role === 'instructor' && profile.instructor_id != null
    ? {
        id: Number(profile.instructor_id), user,
        department: profile.department ?? null,
        staff_id: profile.staff_id ?? '',
        level: Array.isArray(profile.level) ? profile.level : [],
      } as Instructor
    : null;

  return { user, studentProfile, instructorProfile };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [studentProfile, setStudentProfile] = useState<Student | null>(null);
  const [instructorProfile, setInstructorProfile] = useState<Instructor | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const resetUser = useCallback(() => {
    setUser(null);
    setStudentProfile(null);
    setInstructorProfile(null);
    clearToken();
  }, []);

  const applyProfile = useCallback((profile: any) => {
    const normalised = normaliseProfile(profile);
    setUser(normalised.user);
    setStudentProfile(normalised.studentProfile);
    setInstructorProfile(normalised.instructorProfile);
    setUserData(normalised.user.id, normalised.user.username);
    localStorage.setItem('aesa_role', normalised.user.role);
    void supabase?.auth.getSession().then(({ data }) => {
      const authId = data.session?.user.id;
      if (authId) void saveOfflineRecord(`profile:${authId}`, profile).catch(() => undefined);
    });
  }, []);

  const fetchCurrentUser = useCallback(async () => {
    try {
      if (!supabase) return;
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        resetUser();
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cached = await getOfflineRecord<any>(`profile:${session.user.id}`);
        if (cached) applyProfile(cached); else resetUser();
        return;
      }
      const profile = await authApi.getCurrentUser();
      applyProfile(profile);
      void selfAssessmentApi.syncPending().catch(() => undefined);
    } catch (error) {
      console.error('Unable to restore AESAStudy session:', error);
      const { data } = await supabase.auth.getSession();
      const cached = data.session?.user.id ? await getOfflineRecord<any>(`profile:${data.session.user.id}`) : null;
      if (cached) applyProfile(cached); else resetUser();
    } finally {
      setIsLoading(false);
    }
  }, [applyProfile, resetUser]);

  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    // Subscribe before restoring the session so sign-in/sign-out changes are not missed.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session) {
        resetUser();
        setIsLoading(false);
        return;
      }
      // Defer profile queries until after Supabase finishes its auth event callback.
      window.setTimeout(() => {
        if (mounted) void fetchCurrentUser();
      }, 0);
    });

    void fetchCurrentUser();
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchCurrentUser, resetUser]);

  const login = async (username: string, password: string): Promise<User> => {
    const profile = await authApi.login({ username, password });
    applyProfile(profile);
    void selfAssessmentApi.syncPending().catch(() => undefined);
    const result = normaliseProfile(profile).user;
    toast.success('Welcome back!');
    return result;
  };

  const registerStudent = async (data: any) => { await authApi.registerStudent(data); };
  const registerInstructor = async (data: any) => { await authApi.registerInstructor(data); };
  const registerAdmin = async (data: any) => { await authApi.registerAdmin(data); };

  const logout = () => {
    void (async () => {
      try { await supabase?.auth.signOut(); } finally {
        resetUser();
        toast.info('Logged out');
        window.location.hash = '#/login';
      }
    })();
  };

  const updateProfile = async (data: Record<string, any> | FormData) => {
    try {
      if (data instanceof FormData) await authApi.updateProfilePicture(data);
      else await authApi.updateProfile(data);
      const profile = await authApi.getCurrentUser();
      applyProfile(profile);
      void selfAssessmentApi.syncPending().catch(() => undefined);
      toast.success('Profile updated!');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update profile');
      throw error;
    }
  };

  const deleteAccount = async () => {
    try {
      await authApi.deleteAccount();
      resetUser();
      toast.success('Account deleted');
      window.location.hash = '#/login';
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete account');
      throw error;
    }
  };

  const hasRole = (role: UserRole | UserRole[]) => {
    if (!user) return false;
    return Array.isArray(role) ? role.includes(user.role) : user.role === role;
  };

  return (
    <AuthContext.Provider value={{
      user,
      studentProfile,
      instructorProfile,
      isAuthenticated: !!user,
      isLoading,
      isStudent: user?.role === 'student',
      isInstructor: user?.role === 'instructor',
      isAdmin: user?.role === 'admin',
      login,
      registerStudent,
      registerInstructor,
      registerAdmin,
      logout,
      updateProfile,
      deleteAccount,
      refreshUser: fetchCurrentUser,
      hasRole,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
