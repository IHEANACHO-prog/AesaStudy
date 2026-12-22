// ============================================
// AESA — Sign in and create account (one experience for everyone)
// PASTE TO: src/pages/AuthPage.tsx
//
// No role choice, no matric number, no staff ID, no department or level.
// Everyone signs up the same way and sees the same app.
// ============================================

import React, { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/useAuth';

const CYAN = '#06b6d4';
const BORDER = 'rgba(255,255,255,0.08)';

type Tab = 'login' | 'register';

const emptyRegister = { first_name: '', last_name: '', username: '', email: '', password: '', confirm: '' };

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 13px', borderRadius: 10, border: `1px solid ${BORDER}`,
  background: '#111827', color: '#f4f6fb', WebkitTextFillColor: '#f4f6fb', caretColor: '#22d3ee',
  colorScheme: 'dark', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box',
};
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em',
  textTransform: 'uppercase', color: '#94a3b8', marginBottom: 6,
};
const buttonStyle: React.CSSProperties = {
  width: '100%', padding: '12px', borderRadius: 10, border: 'none', cursor: 'pointer',
  background: `linear-gradient(135deg, ${CYAN}, #0891b2)`, color: '#fff', fontWeight: 800, fontSize: '0.9rem',
};

const AuthPage: React.FC = () => {
  const { login, registerStudent, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>('login');
  const [busy, setBusy] = useState(false);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [regForm, setRegForm] = useState(emptyRegister);

  if (isAuthenticated && user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  }

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginForm.username.trim() || !loginForm.password) {
      toast.error('Enter your username or email and your password.');
      return;
    }
    setBusy(true);
    try {
      const res: any = await login(loginForm.username.trim(), loginForm.password);
      navigate(res?.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    } catch (err: any) {
      toast.error(err?.message || 'Sign-in failed. Check your details and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    const f = regForm;
    if (!f.first_name.trim() || !f.last_name.trim() || !f.username.trim() || !f.email.trim() || !f.password) {
      toast.error('Please fill in every field.');
      return;
    }
    if (f.password.length < 8) {
      toast.error('Your password must be at least 8 characters.');
      return;
    }
    if (f.password !== f.confirm) {
      toast.error('The passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await registerStudent({
        first_name: f.first_name.trim(),
        last_name: f.last_name.trim(),
        username: f.username.trim(),
        email: f.email.trim(),
        password: f.password,
      });
      toast.success('Account created. You can sign in now.');
      setLoginForm({ username: f.username.trim(), password: '' });
      setRegForm(emptyRegister);
      setTab('login');
    } catch (err: any) {
      toast.error(err?.message || 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '10px', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem',
    background: active ? 'rgba(6,182,212,0.12)' : 'transparent',
    color: active ? CYAN : '#64748b', borderBottom: active ? `2px solid ${CYAN}` : `2px solid ${BORDER}`,
  });

  return (
    <div style={{ minHeight: '100vh', background: '#07090f', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 16px', colorScheme: 'dark' }}>
      <div style={{ width: '100%', maxWidth: 420, background: '#0d1526', borderRadius: 20, border: `1px solid ${BORDER}`, padding: 28, boxShadow: '0 16px 48px rgba(0,0,0,0.4)' }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <img
  src="./icon.png"
  alt="AESA logo"
  style={{
    width: 96, height: 96, objectFit: 'contain', display: 'block', margin: '0 auto 12px',
    padding: 8, borderRadius: 22, background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 8px 28px rgba(6,182,212,0.18)',
  }}
/>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#f4f6fb', letterSpacing: '0.02em' }}>AESA</div>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: 2 }}>
            Learning Management System
          </div>
        </div>

        <div style={{ display: 'flex', marginBottom: 22 }}>
          <button type="button" style={tabStyle(tab === 'login')} onClick={() => setTab('login')}>Sign In</button>
          <button type="button" style={tabStyle(tab === 'register')} onClick={() => setTab('register')}>Create Account</button>
        </div>

        {tab === 'login' ? (
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={labelStyle}>Username or email</label>
              <input
                style={inputStyle}
                autoComplete="username"
                value={loginForm.username}
                onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
              />
            </div>
            <div>
              <label style={labelStyle}>Password</label>
              <input
                style={inputStyle}
                type="password"
                autoComplete="current-password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
              />
            </div>
            <button type="submit" disabled={busy} style={{ ...buttonStyle, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={labelStyle}>First name</label>
                <input style={inputStyle} value={regForm.first_name}
                  onChange={(e) => setRegForm({ ...regForm, first_name: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>Last name</label>
                <input style={inputStyle} value={regForm.last_name}
                  onChange={(e) => setRegForm({ ...regForm, last_name: e.target.value })} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>Username</label>
              <input style={inputStyle} autoComplete="username" value={regForm.username}
                onChange={(e) => setRegForm({ ...regForm, username: e.target.value })} />
            </div>
            <div>
              <label style={labelStyle}>Email</label>
              <input style={inputStyle} type="email" autoComplete="email" value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} />
            </div>
            <div>
              <label style={labelStyle}>Password</label>
              <input style={inputStyle} type="password" autoComplete="new-password" value={regForm.password}
                onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} />
            </div>
            <div>
              <label style={labelStyle}>Confirm password</label>
              <input style={inputStyle} type="password" autoComplete="new-password" value={regForm.confirm}
                onChange={(e) => setRegForm({ ...regForm, confirm: e.target.value })} />
            </div>
            <button type="submit" disabled={busy} style={{ ...buttonStyle, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'Creating account…' : 'Create Account'}
            </button>
          </form>
        )}
      </div>

      <footer style={{ marginTop: 28, textAlign: 'center', color: '#64748b', fontSize: '0.72rem', lineHeight: 1.7 }}>
        <div style={{ fontWeight: 700, color: '#94a3b8' }}>AESA Learning Management System · V 1.1.0</div>
        <div>University of Nigeria, Nsukka.</div>
        <div>© 2026 Iheanacho C.M. All rights reserved.</div>
      </footer>
    </div>
  );
};

export default AuthPage;
