/**
 * Admin: how many doctors / patients are registered, every record entered by
 * patients and doctors, doctor assignment, and account management.
 */
import { useCallback, useEffect, useState } from 'react';
import { BookOpen, ClipboardList, Database, FileText, FlaskConical, LayoutDashboard, ShieldCheck, Stethoscope, Trash2, Users } from 'lucide-react';
import { api, type PatientSummary, type Report, type User } from '../api';
import { navigate } from '../session';
import { Shell, type NavItem } from '../components/Shell';
import { Badge, Card, Loading, RiskBadge, Stat, ago, fmtDate, fmtDateTime } from '../components/ui';
import { PatientDetailView } from './PatientDetailView';
import { ModelsPage } from './ModelsPage';
import { PasswordCard } from './DoctorPortal';
import { GuidePage, RiskLegend } from '../components/Help';

interface Overview {
  counts: Record<string, number>;
  riskBands: Record<string, number>;
  reportsByType: Record<string, number>;
  doctors: (User & { patientCount: number; notesWritten: number })[];
  patients: PatientSummary[];
}
interface AuditEntry { id: string; actorName: string; actorRole: string; action: string; target: string; detail: string; at: string }
type AdminReport = Report & { patientName: string; uploadedByName: string };
interface AdminNote { id: string; patientName: string; doctorName: string; text: string; category: string; createdAt: string }

const NAV: { section?: string; items: NavItem[] }[] = [
  { items: [
    { path: '/admin', label: 'Overview', icon: <LayoutDashboard size={16} /> },
    { path: '/admin/doctors', label: 'Doctors', icon: <Stethoscope size={16} /> },
    { path: '/admin/patients', label: 'Patients', icon: <Users size={16} />, match: (p) => p.startsWith('/admin/patient') },
    { path: '/admin/records', label: 'Reports & notes', icon: <FileText size={16} /> },
    { path: '/admin/activity', label: 'Activity log', icon: <ClipboardList size={16} /> },
    { path: '/admin/models', label: 'Datasets & models', icon: <Database size={16} /> },
    { path: '/admin/account', label: 'Account', icon: <ShieldCheck size={16} /> },
  ] },
  { section: 'Original simulator tools', items: [
    { path: '/workbench/lab/dashboard', label: 'Simulator lab', icon: <FlaskConical size={16} /> },
  ] },
  { items: [{ path: '/admin/help', label: 'How to use', icon: <BookOpen size={16} /> }] },
];

const TITLES: Record<string, [string, string]> = {
  '/admin': ['Admin overview', 'Everyone registered on CardioCare and everything they have entered'],
  '/admin/doctors': ['Registered doctors', 'Accounts, assigned patients and notes written'],
  '/admin/patients': ['Registered patients', 'Assign doctors and open any patient record'],
  '/admin/records': ['Reports & notes', 'Every report uploaded and every note written'],
  '/admin/activity': ['Activity log', 'Every entry and change made by patients, doctors and admins'],
  '/admin/models': ['Datasets & ML models', 'Kaggle datasets and trained models'],
  '/admin/account': ['Account', 'Admin password'],
  '/admin/help': ['How to use', 'A short guide and where every feature lives'],
};

export function AdminPortal({ path }: { path: string }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [pname, setPname] = useState('');
  const load = useCallback(() => api<Overview>('/admin/overview').then(setOv).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load, path]);
  const pid = path.match(/^\/admin\/patient\/([\w-]+)/)?.[1];
  const onTitle = useCallback((t: string) => setPname(t), []);
  const [title, sub] = pid ? [pname || 'Patient', 'Read-only view of the patient record'] : TITLES[path] ?? TITLES['/admin'];

  const body = () => {
    if (pid) return <PatientDetailView id={pid} canWrite={false} onTitle={onTitle} />;
    if (path === '/admin/models') return <ModelsPage />;
    if (path === '/admin/account') return <div style={{ maxWidth: 460 }}><PasswordCard /></div>;
    if (path === '/admin/activity') return <ActivityLog />;
    if (path === '/admin/help') return <GuidePage role="admin" />;
    if (path === '/admin/records') return <Records />;
    if (!ov) return <Loading />;
    if (path === '/admin/doctors') return <Doctors ov={ov} reload={load} />;
    if (path === '/admin/patients') return <Patients ov={ov} reload={load} />;
    return <Home ov={ov} />;
  };

  return (
    <Shell nav={NAV} path={path} title={title} subtitle={sub}>
      {err && <div className="cc-error">{err}</div>}
      {body()}
    </Shell>
  );
}

function Bars({ data }: { data: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(data));
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return <span className="muted">No data yet.</span>;
  return (
    <div>
      {entries.map(([k, v]) => (
        <div key={k} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 2fr 30px', gap: 10, alignItems: 'center', padding: '5px 0' }} title={`${k}: ${v}`}>
          <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span>
          <div className="cc-meter"><span style={{ width: `${(v / max) * 100}%`, background: '#3a66c4' }} /></div>
          <span className="mono" style={{ textAlign: 'right' }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

function Home({ ov }: { ov: Overview }) {
  const c = ov.counts;
  return (
    <>
      <div className="cc-cols c4">
        <Stat label="Doctors registered" value={c.doctors} />
        <Stat label="Patients registered" value={c.patients} detail={c.unassignedPatients ? `${c.unassignedPatients} without a doctor` : 'All assigned'} />
        <Stat label="Reports uploaded" value={c.reports} />
        <Stat label="High-risk patients" value={c.highRiskPatients} color="var(--cc-high)" />
      </div>
      <div className="cc-cols c4">
        <Stat label="Vital readings" value={c.vitals.toLocaleString('en-IN')} />
        <Stat label="Doctor notes" value={c.notes} />
        <Stat label="Admins" value={c.admins} />
        <Stat label="Total accounts" value={c.doctors + c.patients + c.admins} />
      </div>
      <div className="cc-cols c2" style={{ alignItems: 'start' }}>
        <Card title="Patients by risk band">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(['Low', 'Moderate', 'High', 'Very High'] as const).map((b) => (
              <div className="cc-split" key={b}><RiskBadge band={b} /><b className="mono">{ov.riskBands[b] || 0}</b></div>
            ))}
          </div>
        </Card>
        <Card title="Reports by type" sub="Detected automatically from the OCR text"><Bars data={ov.reportsByType} /></Card>
      </div>
      <RiskLegend />
      <Card title="Newest patients" actions={<a className="cc-btn ghost sm" href="#/admin/patients">All patients</a>} bodyClass="cc-table-wrap">
        <PatientTable patients={[...ov.patients].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)} />
      </Card>
    </>
  );
}

function PatientTable({ patients, doctors, onAssign, onToggle, onDelete }: {
  patients: PatientSummary[]; doctors?: User[];
  onAssign?: (p: PatientSummary, doctorId: string) => void; onToggle?: (u: User) => void; onDelete?: (u: User) => void;
}) {
  return (
    <table className="cc-table">
      <thead><tr><th>Patient</th><th>Age / sex</th><th>Doctor</th><th>Risk</th><th>Reports</th><th>Last vitals</th><th>Joined</th>{onToggle && <th />}</tr></thead>
      <tbody>
        {patients.map((p) => (
          <tr key={p.id}>
            <td><a href={`#/admin/patient/${p.id}`} style={{ fontWeight: 650, textDecoration: 'none' }}>{p.name}</a><div className="muted" style={{ fontSize: 12 }}>{p.email}</div></td>
            <td>{p.patientProfile?.age ?? '—'} / {p.patientProfile?.sex?.[0]?.toUpperCase() ?? '—'}</td>
            <td>
              {onAssign && doctors ? (
                <select value={p.patientProfile?.assignedDoctorId || ''} onChange={(e) => onAssign(p, e.target.value)} style={{ minWidth: 170, padding: '6px 30px 6px 9px', fontSize: 13 }}>
                  <option value="">Unassigned</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              ) : p.doctor?.name ?? <span className="muted">Unassigned</span>}
            </td>
            <td><RiskBadge band={p.risk.band} score={p.risk.score} /></td>
            <td className="num">{p.reportCount}</td>
            <td className="muted">{ago(p.latestVitals?.recordedAt)}</td>
            <td className="muted">{fmtDate(p.createdAt)}</td>
            {onToggle && (
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="cc-btn ghost sm" onClick={() => onToggle(p)}>{p.active === false ? 'Activate' : 'Deactivate'}</button>{' '}
                <button className="cc-btn danger sm" onClick={() => onDelete?.(p)} aria-label="Delete"><Trash2 size={13} /></button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function useUserActions(reload: () => void) {
  const [err, setErr] = useState('');
  const toggle = async (u: User) => {
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body: { active: u.active === false } }); reload(); } catch (e: any) { setErr(e.message); }
  };
  const del = async (u: User) => {
    if (!confirm(`Delete ${u.name}? ${u.role === 'patient' ? 'All their reports, vitals and notes will be deleted.' : 'Their patients will become unassigned.'}`)) return;
    try { await api(`/admin/users/${u.id}`, { method: 'DELETE' }); reload(); } catch (e: any) { setErr(e.message); }
  };
  return { err, setErr, toggle, del };
}

function Patients({ ov, reload }: { ov: Overview; reload: () => void }) {
  const { err, setErr, toggle, del } = useUserActions(reload);
  const assign = async (p: PatientSummary, doctorId: string) => {
    try { await api(`/admin/patients/${p.id}/assign`, { method: 'PUT', body: { doctorId: doctorId || null } }); reload(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Card title={`${ov.patients.length} patients`} bodyClass="cc-table-wrap">
      {err && <div className="cc-error" style={{ margin: 14 }}>{err}</div>}
      <PatientTable patients={ov.patients} doctors={ov.doctors} onAssign={assign} onToggle={toggle} onDelete={del} />
    </Card>
  );
}

function Doctors({ ov, reload }: { ov: Overview; reload: () => void }) {
  const { err, toggle, del } = useUserActions(reload);
  return (
    <Card title={`${ov.doctors.length} doctors`} bodyClass="cc-table-wrap">
      {err && <div className="cc-error" style={{ margin: 14 }}>{err}</div>}
      <table className="cc-table">
        <thead><tr><th>Doctor</th><th>Specialization</th><th>Hospital</th><th>Licence</th><th>Patients</th><th>Notes</th><th>Last login</th><th>Status</th><th /></tr></thead>
        <tbody>
          {ov.doctors.map((d) => (
            <tr key={d.id}>
              <td><b>{d.name}</b><div className="muted" style={{ fontSize: 12 }}>{d.email}{d.phone ? ` · ${d.phone}` : ''}</div></td>
              <td>{d.doctorProfile?.specialization}</td>
              <td>{d.doctorProfile?.hospital || '—'}</td>
              <td className="mono">{d.doctorProfile?.licenseNo || '—'}</td>
              <td className="num">{d.patientCount}</td>
              <td className="num">{d.notesWritten}</td>
              <td className="muted">{ago(d.lastLoginAt)}</td>
              <td>{d.active === false ? <Badge kind="high">Inactive</Badge> : <Badge kind="ok">Active</Badge>}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="cc-btn ghost sm" onClick={() => toggle(d)}>{d.active === false ? 'Activate' : 'Deactivate'}</button>{' '}
                <button className="cc-btn danger sm" onClick={() => del(d)} aria-label="Delete"><Trash2 size={13} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Records() {
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [notes, setNotes] = useState<AdminNote[]>([]);
  useEffect(() => {
    api<AdminReport[]>('/admin/reports').then(setReports).catch(() => setReports([]));
    api<AdminNote[]>('/admin/notes').then(setNotes).catch(() => {});
  }, []);
  if (!reports) return <Loading />;
  return (
    <>
      <Card title={`Reports (${reports.length})`} sub="Uploaded by patients and doctors" bodyClass="cc-table-wrap">
        <table className="cc-table">
          <thead><tr><th>Uploaded</th><th>Patient</th><th>Uploaded by</th><th>File</th><th>Detected type</th><th>Values</th><th>Out of range</th></tr></thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id} className="click" onClick={() => navigate(`/admin/patient/${r.patientId}`)}>
                <td>{fmtDateTime(r.createdAt)}</td><td>{r.patientName}</td>
                <td>{r.uploadedByName} <span className="muted">({r.uploadedByRole})</span></td>
                <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.fileName}</td>
                <td><Badge kind={r.classification.isBloodReport ? 'high' : 'info'}>{r.classification.isBloodReport ? 'Blood' : r.classification.category}</Badge> {r.classification.label}</td>
                <td className="num">{r.parameterCount}</td><td className="num">{r.abnormalCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title={`Doctor notes (${notes.length})`} bodyClass="cc-table-wrap">
        <table className="cc-table">
          <thead><tr><th>Date</th><th>Doctor</th><th>Patient</th><th>Type</th><th>Note</th></tr></thead>
          <tbody>
            {notes.length === 0 && <tr><td colSpan={5} className="muted">No notes yet.</td></tr>}
            {notes.map((n) => (
              <tr key={n.id}><td>{fmtDateTime(n.createdAt)}</td><td>{n.doctorName}</td><td>{n.patientName}</td><td><Badge kind="info">{n.category}</Badge></td><td style={{ maxWidth: 420 }}>{n.text}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function ActivityLog() {
  const [role, setRole] = useState('');
  const [list, setList] = useState<AuditEntry[] | null>(null);
  useEffect(() => { setList(null); api<AuditEntry[]>(`/admin/activity${role ? `?role=${role}` : ''}`).then(setList).catch(() => setList([])); }, [role]);
  return (
    <Card title="All entries" sub="Newest first" actions={
      <div className="cc-seg">
        {[['', 'Everyone'], ['patient', 'Patients'], ['doctor', 'Doctors'], ['admin', 'Admins']].map(([v, l]) => (
          <button key={v} className={role === v ? 'active' : ''} onClick={() => setRole(v)}>{l}</button>
        ))}
      </div>
    } bodyClass="cc-table-wrap">
      {!list ? <Loading /> : (
        <table className="cc-table">
          <thead><tr><th>Time</th><th>Who</th><th>Role</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</td><td>{a.actorName}</td>
                <td><Badge kind={a.actorRole === 'doctor' ? 'info' : a.actorRole === 'admin' ? 'high' : 'neutral'}>{a.actorRole}</Badge></td>
                <td className="mono" style={{ fontSize: 12.5 }}>{a.action}</td><td className="ink2">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
