import { useCallback, useEffect, useState } from 'react';
import { Activity, BookOpen, ClipboardList, Eye, FileText, LayoutDashboard, Leaf, LineChart, Stethoscope, Upload, User as UserIcon, Droplet, Gauge, HeartPulse } from 'lucide-react';
import { api, type DoctorSummary, type PatientDetail, type PatientProfile } from '../api';
import { useSession } from '../session';
import { Shell, type NavItem } from '../components/Shell';
import { Badge, Card, Empty, Loading, Vital, ago, fmtDate, sourceLabel } from '../components/ui';
import { RiskPanel } from '../components/RiskPanel';
import { ReportList } from '../components/ReportView';
import { ReportUploader } from '../components/ReportUploader';
import { VitalsChart } from '../components/VitalsChart';
import { LiveMonitor } from './LiveMonitor';
import { GettingStarted, GuidePage, InfoHint, RiskMeaning } from '../components/Help';

function patientNav(id: string): { section?: string; items: NavItem[] }[] {
  return [
    { items: [
      { path: '/patient', label: 'My health', icon: <LayoutDashboard size={16} /> },
      { path: '/patient/reports', label: 'Reports', icon: <FileText size={16} /> },
      { path: '/patient/live', label: 'Live vitals & ECG', icon: <Activity size={16} /> },
      { path: '/patient/profile', label: 'Health profile', icon: <UserIcon size={16} /> },
    ] },
    { section: 'Detailed analysis', items: [
      { path: `/workbench/${id}/landing`, label: 'Health overview', icon: <Eye size={16} /> },
      { path: `/workbench/${id}/dashboard`, label: 'Heart dashboard', icon: <LineChart size={16} /> },
      { path: `/workbench/${id}/report`, label: 'Full report (PDF)', icon: <ClipboardList size={16} /> },
      { path: `/workbench/${id}/healthytip`, label: 'Healthy heart tips', icon: <Leaf size={16} /> },
    ] },
    { items: [{ path: '/patient/help', label: 'How to use', icon: <BookOpen size={16} /> }] },
  ];
}

export function PatientPortal({ path }: { path: string }) {
  const user = useSession((s) => s.user)!;
  const [data, setData] = useState<PatientDetail | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<PatientDetail>('/patient/me').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load, path]);

  const page = path.replace(/^\/patient\/?/, '') || 'home';
  const titles: Record<string, [string, string]> = {
    home: [`Hello, ${user.name.split(' ')[0]}`, 'Your heart-health summary'],
    reports: ['Medical reports', 'Upload reports — text is read with OCR and grouped automatically'],
    live: ['Live vitals & ECG', 'Real-time heart rate, pulse, blood pressure and SpO₂'],
    profile: ['Health profile', 'These details are used by the risk models'],
    help: ['How to use', 'A short guide to every part of CardioCare'],
  };
  const [title, subtitle] = titles[page] ?? titles.home;

  return (
    <Shell nav={patientNav(user.id)} path={path} title={title} subtitle={subtitle}>
      {error && <div className="cc-error">{error}</div>}
      {!data ? <Loading /> : (
        <>
          {page === 'home' && <PatientHome data={data} />}
          {page === 'reports' && (
            <div className="cc-cols side">
              <Card title="Upload new report"><ReportUploader onUploaded={() => load()} /></Card>
              <Card title="My reports" sub={`${data.reports.length} on file`}>
                {data.reports.length ? (
                  <ReportList reports={data.reports} onDelete={async (r) => { if (confirm(`Delete ${r.fileName}?`)) { await api(`/reports/${r.id}`, { method: 'DELETE' }); load(); } }} />
                ) : <Empty icon={<FileText size={26} />} title="No reports yet">Upload a lipid profile, sugar test, ECG or any cardiac report.</Empty>}
              </Card>
            </div>
          )}
          {page === 'live' && <LiveMonitor doctorName={data.doctor?.name} />}
          {page === 'profile' && <ProfileForm data={data} onSaved={setData} />}
          {page === 'help' && <GuidePage role="patient" selfId={user.id} />}
        </>
      )}
    </Shell>
  );
}

function PatientHome({ data }: { data: PatientDetail }) {
  const v = data.vitals[data.vitals.length - 1];
  return (
    <>
      {!data.doctor && (
        <div className="cc-info">You have not chosen a doctor yet. <a href="#/patient/profile">Choose your doctor</a> so they can review your reports and live readings.</div>
      )}
      <GettingStarted data={data} />
      <div className="cc-cols c4">
        <Vital icon={<HeartPulse size={14} color="var(--cc-heart)" />} label="Heart rate" value={v?.heartRate} unit="bpm" sub={v ? `${sourceLabel(v.source)} · ${ago(v.recordedAt)}` : 'No readings yet'} />
        <Vital icon={<Gauge size={14} color="var(--cc-primary)" />} label="Blood pressure" value={v?.systolic ? `${v.systolic}/${v.diastolic}` : undefined} unit="mmHg" sub="Latest reading" />
        <Vital icon={<Droplet size={14} color="var(--cc-primary)" />} label="SpO₂" value={v?.spo2} unit="%" sub="Latest reading" />
        <Vital icon={<FileText size={14} />} label="Reports" value={data.reports.length} sub={data.reports[0] ? `Last: ${fmtDate(data.reports[0].createdAt)}` : 'Upload your first report'} />
      </div>
      <div className="cc-cols side">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <Card title={<>Vitals trend<InfoHint text="Every heart-rate, blood-pressure and oxygen reading you have shared. Hover a line to see the exact value and time." /></>} sub={`${data.vitals.length} readings`} actions={<a className="cc-btn ghost sm" href="#/patient/live"><Activity size={14} />Start live monitoring</a>}>
            <VitalsChart vitals={data.vitals} />
          </Card>
          <Card title="Recent reports" actions={<a className="cc-btn ghost sm" href="#/patient/reports"><Upload size={14} />Upload</a>}>
            {data.reports.length ? <ReportList reports={data.reports.slice(0, 4)} /> : <Empty icon={<FileText size={26} />} title="No reports yet" />}
          </Card>
          {data.notes.length > 0 && (
            <Card title="Notes from your doctor">
              {data.notes.slice(0, 3).map((n) => (
                <div className="cc-note" key={n.id}><div className="meta">{n.doctorName} · {fmtDate(n.createdAt)} · {n.category}</div><p>{n.text}</p></div>
              ))}
            </Card>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <RiskPanel risk={data.risk} />
          <RiskMeaning risk={data.risk} />
          <Card title="My doctor">
            {data.doctor ? (
              <div className="cc-user" style={{ color: 'inherit' }}>
                <div className="cc-avatar" style={{ background: 'var(--cc-primary)' }}><Stethoscope size={16} /></div>
                <div><b style={{ color: 'var(--cc-ink)' }}>{data.doctor.name}</b><div className="muted" style={{ fontSize: 12.5 }}>{data.doctor.specialization}{data.doctor.hospital ? ` · ${data.doctor.hospital}` : ''}</div></div>
              </div>
            ) : <span className="muted">Not assigned</span>}
          </Card>
          <p className="muted" style={{ fontSize: 12 }}>This score is a screening aid for early detection, not a diagnosis. Always follow your doctor's advice.</p>
        </div>
      </div>
    </>
  );
}

function ProfileForm({ data, onSaved }: { data: PatientDetail; onSaved: (d: PatientDetail) => void }) {
  const p = data.patient.patientProfile || {};
  const [f, setF] = useState<PatientProfile & { name: string; phone: string }>({ ...p, name: data.patient.name, phone: data.patient.phone || '' });
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [doctorId, setDoctorId] = useState(p.assignedDoctorId || '');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api<DoctorSummary[]>('/doctors').then(setDoctors).catch(() => {}); }, []);
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const numIn = (k: keyof PatientProfile, label: string, extra: Record<string, number> = {}) => (
    <div className="cc-field"><label>{label}</label><input type="number" {...extra} value={(f[k] as number | undefined) ?? ''} onChange={(e) => set(k, e.target.value === '' ? undefined : Number(e.target.value))} /></div>
  );
  const chk = (k: keyof PatientProfile, label: string) => (
    <label className="cc-check"><input type="checkbox" checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} />{label}</label>
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      if (doctorId && doctorId !== p.assignedDoctorId) await api('/patient/doctor', { method: 'PUT', body: { doctorId } });
      const d = await api<PatientDetail>('/patient/profile', { method: 'PUT', body: f });
      onSaved(d);
      setMsg('Saved. Your risk score has been updated.');
    } catch (e: any) { setErr(e.message); }
  };
  const bmi = f.heightCm && f.weightKg ? (f.weightKg / (f.heightCm / 100) ** 2).toFixed(1) : null;

  return (
    <form onSubmit={save} className="cc-cols c2" style={{ alignItems: 'start' }}>
      <Card title="Personal details">
        {msg && <div className="cc-success">{msg}</div>}
        {err && <div className="cc-error">{err}</div>}
        <div className="cc-grid-2">
          <div className="cc-field"><label>Full name</label><input type="text" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div className="cc-field"><label>Phone</label><input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          {numIn('age', 'Age (years)', { min: 1, max: 110 })}
          <div className="cc-field"><label>Sex</label>
            <select value={f.sex || ''} onChange={(e) => set('sex', e.target.value || undefined)}><option value="">Select</option><option value="male">Male</option><option value="female">Female</option></select>
          </div>
          {numIn('heightCm', 'Height (cm)', { min: 50, max: 250 })}
          {numIn('weightKg', 'Weight (kg)', { min: 10, max: 300 })}
        </div>
        {bmi && <div className="muted" style={{ marginBottom: 12 }}>BMI: <b className="mono" style={{ color: 'var(--cc-ink)' }}>{bmi}</b></div>}
        <div className="cc-field">
          <label>Assigned doctor</label>
          <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Choose a doctor</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} — {d.specialization}</option>)}
          </select>
        </div>
        <div className="cc-field"><label>Current medicines</label><textarea value={f.medications || ''} onChange={(e) => set('medications', e.target.value)} placeholder="e.g. Atorvastatin 20 mg, Metformin 500 mg" /></div>
      </Card>
      <Card title="Risk factors & symptoms" actions={<Badge kind="info">Used by the ML models</Badge>}>
        <div className="cc-grid-2">
          <div className="cc-field"><label>Smoking</label>
            <select value={f.smoking || ''} onChange={(e) => set('smoking', e.target.value || undefined)}><option value="">Select</option><option value="never">Never</option><option value="former">Former smoker</option><option value="current">Current smoker</option></select>
          </div>
          {f.smoking === 'current' ? numIn('cigsPerDay', 'Cigarettes per day', { min: 0, max: 80 }) : <div />}
          <div className="cc-field"><label>Chest pain</label>
            <select value={f.chestPain || ''} onChange={(e) => set('chestPain', e.target.value || undefined)}><option value="">Select</option><option value="none">None</option><option value="atypical">Sometimes / unclear</option><option value="typical">On exertion, relieved by rest</option></select>
          </div>
          <div className="cc-field"><label>Physical activity</label>
            <select value={f.activity || ''} onChange={(e) => set('activity', e.target.value || undefined)}><option value="">Select</option><option value="sedentary">Sedentary</option><option value="moderate">Moderate</option><option value="active">Active</option></select>
          </div>
        </div>
        <div className="cc-grid-2">
          {chk('diabetes', 'Diabetes')}
          {chk('hypertension', 'High blood pressure')}
          {chk('bpMeds', 'Taking BP medicines')}
          {chk('priorStroke', 'Had a stroke before')}
          {chk('familyHistoryCAD', 'Heart disease in family (early age)')}
          {chk('exerciseAngina', 'Chest pain during exercise')}
          {chk('dyspnea', 'Breathlessness')}
        </div>
        <div className="cc-sep" />
        <button className="cc-btn">Save profile</button>
      </Card>
    </form>
  );
}
