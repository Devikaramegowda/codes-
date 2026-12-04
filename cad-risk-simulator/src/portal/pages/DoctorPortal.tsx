import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Brain, Database, FlaskConical, Gauge, LayoutDashboard, Search, User as UserIcon, Users } from 'lucide-react';
import { api, type PatientSummary, type User } from '../api';
import { navigate, useSession } from '../session';
import { Shell, type NavItem } from '../components/Shell';
import { Badge, Card, Empty, Loading, RiskBadge, Stat, ago } from '../components/ui';
import { PatientDetailView } from './PatientDetailView';
import { ModelsPage } from './ModelsPage';
import { GuidePage, InfoHint, RiskLegend } from '../components/Help';

const NAV: { section?: string; items: NavItem[] }[] = [
  { items: [
    { path: '/doctor', label: 'My patients', icon: <Users size={16} />, match: (p) => p === '/doctor' || p.startsWith('/doctor/patient') },
    { path: '/doctor/models', label: 'Datasets & ML models', icon: <Database size={16} /> },
    { path: '/doctor/profile', label: 'My profile', icon: <UserIcon size={16} /> },
  ] },
  { section: 'Original simulator tools', items: [
    { path: '/workbench/lab/scenarios', label: 'Simulator lab', icon: <FlaskConical size={16} /> },
    { path: '/workbench/lab/echonext', label: 'EchoNext ECG model', icon: <Brain size={16} /> },
    { path: '/workbench/lab/riskengine', label: 'Risk engine', icon: <Gauge size={16} /> },
  ] },
  { items: [{ path: '/doctor/help', label: 'How to use', icon: <BookOpen size={16} /> }] },
];

export function DoctorPortal({ path }: { path: string }) {
  const user = useSession((s) => s.user)!;
  const [patientName, setPatientName] = useState('');
  const pid = path.match(/^\/doctor\/patient\/([\w-]+)/)?.[1];
  const onTitle = useCallback((t: string) => setPatientName(t), []);

  let title = `Welcome, ${user.name}`;
  let sub = 'Patients assigned to you, sorted by cardio risk';
  if (pid) { title = patientName || 'Patient'; sub = 'Reports, live ECG, vitals and risk score'; }
  if (path === '/doctor/models') { title = 'Datasets & ML models'; sub = 'Kaggle heart-disease datasets used to train the risk models'; }
  if (path === '/doctor/profile') { title = 'My profile'; sub = 'Shown to patients when they choose a doctor'; }
  if (path === '/doctor/help') { title = 'How to use'; sub = 'A short guide and where every feature lives'; }

  return (
    <Shell nav={NAV} path={path} title={title} subtitle={sub} actions={pid ? <a className="cc-btn ghost" href="#/doctor"><LayoutDashboard size={14} />All patients</a> : undefined}>
      {pid ? <PatientDetailView id={pid} canWrite onTitle={onTitle} />
        : path === '/doctor/models' ? <ModelsPage />
        : path === '/doctor/profile' ? <DoctorProfileForm />
        : path === '/doctor/help' ? <GuidePage role="doctor" />
        : <PatientList />}
    </Shell>
  );
}

function PatientList() {
  const [list, setList] = useState<PatientSummary[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => api<PatientSummary[]>('/doctor/patients').then(setList).catch((e) => setError(e.message));
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  if (error) return <div className="cc-error">{error}</div>;
  if (!list) return <Loading />;
  const shown = list.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.email.includes(q.toLowerCase()));
  const live = list.filter((p) => p.latestVitals && Date.now() - new Date(p.latestVitals.recordedAt).getTime() < 20000).length;
  return (
    <>
      <div className="cc-cols c4">
        <Stat label="Assigned patients" value={list.length} detail="Patients who chose you or were assigned by the admin" />
        <Stat label="High / very high risk" value={list.filter((p) => p.risk.score >= 55).length} color="var(--cc-high)" />
        <Stat label="With alerts" value={list.filter((p) => p.risk.alerts > 0).length} />
        <Stat label="Streaming live now" value={live} color={live ? 'var(--cc-teal)' : undefined} detail="Sent a reading in the last 20 s" />
      </div>
      <RiskLegend />
      <Card
        title="Patients"
        sub="Click a patient to open their record"
        actions={<div style={{ position: 'relative' }}><Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--cc-ink-3)' }} /><input type="text" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 30, width: 240 }} /></div>}
        bodyClass="cc-table-wrap"
      >
        {shown.length === 0 ? <Empty icon={<Users size={26} />} title="No patients yet">Patients appear here when they choose you as their doctor or the admin assigns them.</Empty> : (
          <table className="cc-table">
            <thead><tr><th>Patient</th><th>Age / sex</th><th>Risk</th><th>10-yr CHD <InfoHint text="Chance of coronary heart disease in the next 10 years, from the model trained on the Kaggle Framingham dataset." /></th><th>Heart rate</th><th>BP</th><th>SpO₂</th><th>Reports</th><th>Last reading</th></tr></thead>
            <tbody>
              {shown.map((p) => {
                const v = p.latestVitals;
                const isLive = v && Date.now() - new Date(v.recordedAt).getTime() < 20000;
                return (
                  <tr key={p.id} className="click" onClick={() => navigate(`/doctor/patient/${p.id}`)}>
                    <td><b>{p.name}</b><div className="muted" style={{ fontSize: 12 }}>{p.email}</div></td>
                    <td>{p.patientProfile?.age ?? '—'} / {p.patientProfile?.sex?.[0]?.toUpperCase() ?? '—'}</td>
                    <td><RiskBadge band={p.risk.band} score={p.risk.score} />{p.risk.alerts > 0 && <Badge kind="high">{p.risk.alerts} alert</Badge>}</td>
                    <td className="num">{p.risk.framingham10y}%</td>
                    <td className="num">{v?.heartRate ?? '—'}</td>
                    <td className="num">{v?.systolic ? `${v.systolic}/${v.diastolic}` : '—'}</td>
                    <td className="num">{v?.spo2 ?? '—'}</td>
                    <td className="num">{p.reportCount}</td>
                    <td>{isLive ? <Badge kind="live" dot pulse>Live</Badge> : <span className="muted">{ago(v?.recordedAt)}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function DoctorProfileForm() {
  const { user, setUser } = useSession();
  const [f, setF] = useState({ name: user!.name, phone: user!.phone || '', ...user!.doctorProfile });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ user: User }>('/doctor/profile', { method: 'PUT', body: f });
      setUser(r.user);
      setMsg('Profile saved.');
      setErr('');
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="cc-cols c2" style={{ alignItems: 'start' }}>
      <Card title="Doctor details">
        {msg && <div className="cc-success">{msg}</div>}
        {err && <div className="cc-error">{err}</div>}
        <form onSubmit={save}>
          <div className="cc-grid-2">
            <div className="cc-field"><label>Name</label><input type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="cc-field"><label>Phone</label><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="cc-field"><label>Specialization</label><input type="text" value={f.specialization || ''} onChange={(e) => setF({ ...f, specialization: e.target.value })} /></div>
            <div className="cc-field"><label>Licence no.</label><input type="text" value={f.licenseNo || ''} onChange={(e) => setF({ ...f, licenseNo: e.target.value })} /></div>
          </div>
          <div className="cc-field"><label>Hospital / clinic</label><input type="text" value={f.hospital || ''} onChange={(e) => setF({ ...f, hospital: e.target.value })} /></div>
          <button className="cc-btn">Save</button>
        </form>
      </Card>
      <PasswordCard />
    </div>
  );
}

export function PasswordCard() {
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  return (
    <Card title="Change password">
      {msg && <div className="cc-success">{msg}</div>}
      {err && <div className="cc-error">{err}</div>}
      <form onSubmit={async (e) => {
        e.preventDefault();
        try { await api('/auth/password', { method: 'PUT', body: { currentPassword: cur, newPassword: nw } }); setMsg('Password changed.'); setErr(''); setCur(''); setNw(''); } catch (e: any) { setErr(e.message); setMsg(''); }
      }}>
        <div className="cc-field"><label>Current password</label><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
        <div className="cc-field"><label>New password</label><input type="password" minLength={6} value={nw} onChange={(e) => setNw(e.target.value)} /></div>
        <button className="cc-btn ghost">Update password</button>
      </form>
    </Card>
  );
}
