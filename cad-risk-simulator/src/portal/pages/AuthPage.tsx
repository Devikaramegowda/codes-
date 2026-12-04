/**
 * Landing + Login + Register.
 * Login asks the user to pick their role from a dropdown: Patient / Doctor / Admin.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ShieldCheck, Stethoscope, User as UserIcon } from 'lucide-react';
import { api, type DoctorSummary, type Role } from '../api';
import { homeFor, navigate, useSession } from '../session';
import { Brand } from '../components/Shell';

const ROLES: { id: Role; label: string; desc: string; icon: React.ReactNode }[] = [
  { id: 'patient', label: 'Patient', desc: 'Upload reports, track vitals, see your risk', icon: <UserIcon size={16} /> },
  { id: 'doctor', label: 'Doctor', desc: 'Review assigned patients, ECG & risk', icon: <Stethoscope size={16} /> },
  { id: 'admin', label: 'Admin', desc: 'Manage users and view all records', icon: <ShieldCheck size={16} /> },
];

function RoleDropdown({ value, onChange, roles = ROLES }: { value: Role | null; onChange: (r: Role) => void; roles?: typeof ROLES }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const sel = roles.find((r) => r.id === value);
  return (
    <div className="cc-role" ref={ref}>
      <button type="button" className="cc-role-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ico">{sel ? sel.icon : <UserIcon size={16} />}</span>
        <span style={{ flex: 1 }}>
          <b>{sel ? sel.label : 'Select your role'}</b>
          <small>{sel ? sel.desc : 'Patient, Doctor or Admin'}</small>
        </span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="cc-role-menu" role="listbox">
          {roles.map((r) => (
            <button type="button" key={r.id} role="option" aria-selected={value === r.id} className="cc-role-opt" onClick={() => { onChange(r.id); setOpen(false); }}>
              <span className="cc-role-btn" style={{ border: 0, padding: 0, background: 'none' }}>
                <span className="ico">{r.icon}</span>
                <span><b>{r.label}</b><small>{r.desc}</small></span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function HeroEcg() {
  // decorative trace for the landing panel
  const pts: string[] = [];
  for (let x = 0; x <= 1200; x += 4) {
    const t = (x % 240) / 240;
    let y = 0;
    if (t > 0.1 && t < 0.16) y = -6 * Math.sin(((t - 0.1) / 0.06) * Math.PI);
    if (t > 0.22 && t < 0.24) y = 8;
    if (t >= 0.24 && t < 0.27) y = -46;
    if (t >= 0.27 && t < 0.29) y = 14;
    if (t > 0.42 && t < 0.56) y = -12 * Math.sin(((t - 0.42) / 0.14) * Math.PI);
    pts.push(`${x},${60 + y}`);
  }
  return (
    <svg className="cc-hero-ecg" viewBox="0 0 1200 120" preserveAspectRatio="none" height="120" aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke="#e0485e" strokeWidth="2" />
    </svg>
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  return (
    <div className="cc-auth">
      <section className="cc-auth-hero">
        <Brand />
        <div style={{ position: 'relative' }}>
          <h1>Predict coronary artery disease before it strikes.</h1>
          <p style={{ marginTop: 12 }}>
            Upload lab and cardiac reports — the text is read with OCR, sorted by report type and grouped into one clean record.
            Live heart rate, pulse, SpO₂ and ECG stream to the assigned doctor, and machine-learning models trained on Kaggle
            heart-disease datasets estimate risk early.
          </p>
        </div>
        <HeroEcg />
        <div className="cc-hero-points">
          <div className="cc-hero-point"><b>OCR report reading</b><span>PDF, scanned image or text — blood, ECG, echo, TMT, CT.</span></div>
          <div className="cc-hero-point"><b>Real-time vitals</b><span>Wearable / Bluetooth heart-rate monitor or manual entry.</span></div>
          <div className="cc-hero-point"><b>Explainable risk score</b><span>Framingham + UCI ML models and clinical biomarker rules.</span></div>
          <div className="cc-hero-point"><b>Three secure portals</b><span>Patient, doctor and admin with role-based access.</span></div>
        </div>
      </section>
      <section className="cc-auth-panel">{mode === 'login' ? <LoginForm /> : <RegisterForm />}</section>
    </div>
  );
}

function LoginForm() {
  const login = useSession((s) => s.login);
  const [role, setRole] = useState<Role | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) return setError('Please select whether you are a Patient, Doctor or Admin.');
    setBusy(true);
    setError('');
    try {
      const u = await login(email, password, role);
      navigate(homeFor(u.role));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (r: Role) => {
    setRole(r);
    setEmail(r === 'admin' ? 'admin@cardiocare.in' : r === 'doctor' ? 'ananya.rao@cardiocare.in' : 'lakshmi.narayan@example.com');
    setPassword(r === 'admin' ? 'Admin@123' : r === 'doctor' ? 'Doctor@123' : 'Patient@123');
  };

  return (
    <form className="cc-auth-card" onSubmit={submit}>
      <h2>Sign in</h2>
      <p className="muted" style={{ marginBottom: 22 }}>Choose your role, then enter your email and password.</p>
      {error && <div className="cc-error">{error}</div>}
      <div className="cc-field">
        <label>Login as</label>
        <RoleDropdown value={role} onChange={setRole} />
      </div>
      <div className="cc-field">
        <label htmlFor="em">Email</label>
        <input id="em" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="cc-field">
        <label htmlFor="pw">Password</label>
        <input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      <button className="cc-btn block" disabled={busy}>{busy ? 'Signing in…' : role ? `Sign in as ${role[0].toUpperCase() + role.slice(1)}` : 'Sign in'}</button>
      <p style={{ marginTop: 16, textAlign: 'center' }} className="ink2">
        New here? <a href="#/register">Create a patient or doctor account</a>
      </p>
      <div className="cc-demo">
        <b>Demo accounts</b> (created on first start) — click to fill:<br />
        <button type="button" onClick={() => fillDemo('patient')}>Patient</button> · <button type="button" onClick={() => fillDemo('doctor')}>Doctor</button> · <button type="button" onClick={() => fillDemo('admin')}>Admin</button>
      </div>
    </form>
  );
}

function RegisterForm() {
  const register = useSession((s) => s.register);
  const [role, setRole] = useState<Role | null>('patient');
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [f, setF] = useState<Record<string, string>>({ name: '', email: '', password: '', confirm: '', phone: '', age: '', sex: '', doctorId: '', specialization: 'Cardiology', hospital: '', licenseNo: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => { api<DoctorSummary[]>('/doctors').then(setDoctors).catch(() => setDoctors([])); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      const u = await register({ ...f, role });
      navigate(homeFor(u.role));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cc-auth-card" onSubmit={submit} style={{ maxWidth: 480 }}>
      <h2>Create account</h2>
      <p className="muted" style={{ marginBottom: 22 }}>Admin accounts are created by the system and cannot be registered.</p>
      {error && <div className="cc-error">{error}</div>}
      <div className="cc-field">
        <label>Register as</label>
        <RoleDropdown value={role} onChange={setRole} roles={ROLES.filter((r) => r.id !== 'admin')} />
      </div>
      <div className="cc-field"><label>Full name</label><input type="text" value={f.name} onChange={set('name')} required placeholder={role === 'doctor' ? 'Dr. …' : ''} /></div>
      <div className="cc-grid-2">
        <div className="cc-field"><label>Email</label><input type="email" value={f.email} onChange={set('email')} required /></div>
        <div className="cc-field"><label>Phone</label><input type="tel" value={f.phone} onChange={set('phone')} /></div>
        <div className="cc-field"><label>Password</label><input type="password" value={f.password} onChange={set('password')} required minLength={6} /></div>
        <div className="cc-field"><label>Confirm password</label><input type="password" value={f.confirm} onChange={set('confirm')} required minLength={6} /></div>
      </div>
      {role === 'patient' && (
        <>
          <div className="cc-grid-2">
            <div className="cc-field"><label>Age</label><input type="number" min={1} max={110} value={f.age} onChange={set('age')} /></div>
            <div className="cc-field"><label>Sex</label>
              <select value={f.sex} onChange={set('sex')}><option value="">Select</option><option value="male">Male</option><option value="female">Female</option></select>
            </div>
          </div>
          <div className="cc-field">
            <label>Your doctor</label>
            <select value={f.doctorId} onChange={set('doctorId')}>
              <option value="">Choose later</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} — {d.specialization}</option>)}
            </select>
            <span className="hint">Only this doctor will be able to see your reports and readings.</span>
          </div>
        </>
      )}
      {role === 'doctor' && (
        <div className="cc-grid-2">
          <div className="cc-field"><label>Specialization</label><input type="text" value={f.specialization} onChange={set('specialization')} /></div>
          <div className="cc-field"><label>Registration / licence no.</label><input type="text" value={f.licenseNo} onChange={set('licenseNo')} /></div>
          <div className="cc-field" style={{ gridColumn: '1 / -1' }}><label>Hospital / clinic</label><input type="text" value={f.hospital} onChange={set('hospital')} /></div>
        </div>
      )}
      <button className="cc-btn block" disabled={busy || !role}>{busy ? 'Creating…' : 'Create account'}</button>
      <p style={{ marginTop: 16, textAlign: 'center' }} className="ink2">Already registered? <a href="#/">Sign in</a></p>
    </form>
  );
}
