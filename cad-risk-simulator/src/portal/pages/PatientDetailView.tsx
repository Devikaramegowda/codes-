/**
 * Full patient record for the assigned doctor (and the admin, read-only):
 * risk score + explanation, live ECG, vitals, grouped report data, notes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, ClipboardList, Droplet, FileText, Gauge, HeartPulse, MonitorPlay, Send } from 'lucide-react';
import { InfoHint } from '../components/Help';
import { api, type PatientDetail, type Vital } from '../api';
import { Badge, Card, Empty, Loading, Vital as VitalTile, ago, fmtDate, fmtDateTime, sourceLabel } from '../components/ui';
import { RiskExplain, RiskPanel } from '../components/RiskPanel';
import { EcgMonitor } from '../components/EcgMonitor';
import { VitalsChart } from '../components/VitalsChart';
import { GroupedData, ReportHeader, ReportList } from '../components/ReportView';
import { ReportUploader } from '../components/ReportUploader';
import { navigate } from '../session';

const TABS = ['Overview', 'Reports & extracted data', 'Vitals history', 'Notes', 'Risk inputs'] as const;
const TAB_HELP: Record<(typeof TABS)[number], string> = {
  Overview: 'Latest vitals, ECG, trends and the risk score',
  'Reports & extracted data': 'Every uploaded report, its detected type and all values grouped',
  'Vitals history': 'Every reading with time and source',
  Notes: 'Your notes for this patient (the patient can read them)',
  'Risk inputs': 'Which values produced the risk score and where each came from',
};

export function PatientDetailView({ id, canWrite, onTitle }: { id: string; canWrite: boolean; onTitle?: (t: string) => void }) {
  const [data, setData] = useState<PatientDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const lastRef = useRef<string>('');

  const load = useCallback(() => api<PatientDetail>(`/patients/${id}`).then((d) => {
    setData(d);
    onTitle?.(d.patient.name);
    lastRef.current = d.vitals[d.vitals.length - 1]?.recordedAt || '';
  }).catch((e) => setError(e.message)), [id, onTitle]);
  useEffect(() => { load(); }, [load]);

  // real-time: poll for new readings every 5 s and refresh the risk when they arrive
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const fresh = await api<Vital[]>(`/patients/${id}/vitals?since=${encodeURIComponent(lastRef.current)}`);
        if (fresh.length) {
          lastRef.current = fresh[fresh.length - 1].recordedAt;
          setData((d) => (d ? { ...d, vitals: [...d.vitals, ...fresh].slice(-500) } : d));
        }
      } catch { /* ignore transient errors */ }
    }, 5000);
    const r = setInterval(load, 60000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [id, load]);

  if (error) return <div className="cc-error">{error}</div>;
  if (!data) return <Loading />;

  const p = data.patient.patientProfile || {};
  const v = data.vitals[data.vitals.length - 1];
  const isLive = v && Date.now() - new Date(v.recordedAt).getTime() < 20000;
  const lastStrip = [...data.vitals].reverse().find((x) => x.ecgStrip && x.ecgStrip.length > 250);
  const bmi = p.heightCm && p.weightKg ? (p.weightKg / (p.heightCm / 100) ** 2).toFixed(1) : '—';

  return (
    <>
      <Card bodyClass="cc-card-b">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <b style={{ fontSize: 17 }}>{data.patient.name}</b>
              {isLive ? <Badge kind="live" dot pulse>Live now</Badge> : v ? <Badge kind="neutral">Last reading {ago(v.recordedAt)}</Badge> : null}
            </div>
            <div className="muted" style={{ marginTop: 3 }}>
              {p.age ?? '—'} yrs · {p.sex ?? '—'} · BMI {bmi} · {data.patient.email}{data.patient.phone ? ` · ${data.patient.phone}` : ''}
            </div>
            <div className="cc-pill-list" style={{ marginTop: 8 }}>
              {p.smoking === 'current' && <Badge kind="high">Smoker</Badge>}
              {p.diabetes && <Badge kind="high">Diabetes</Badge>}
              {p.hypertension && <Badge kind="high">Hypertension</Badge>}
              {p.familyHistoryCAD && <Badge kind="borderline">Family history</Badge>}
              {p.priorStroke && <Badge kind="high">Prior stroke</Badge>}
              {p.chestPain && p.chestPain !== 'none' && <Badge kind="borderline">Chest pain: {p.chestPain}</Badge>}
              {p.datasetSource && <Badge kind="info">{p.datasetSource}</Badge>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="cc-btn ghost" title="Full report with PDF download and AI explanations (original project)" onClick={() => navigate(`/workbench/${data.patient.id}/report`)}><ClipboardList size={15} />Patient report (PDF)</button>
            <button className="cc-btn ghost" title="Original CAD simulator dashboard loaded with this patient's data" onClick={() => navigate(`/workbench/${data.patient.id}/dashboard`)}><MonitorPlay size={15} />Open in Clinical Workbench</button>
          </div>
        </div>
      </Card>

      <div className="cc-tabs">
        {TABS.map((t) => <button title={TAB_HELP[t]} key={t} className={`cc-tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}{t === 'Notes' && data.notes.length ? ` (${data.notes.length})` : ''}{t.startsWith('Reports') ? ` (${data.reports.length})` : ''}</button>)}
      </div>

      {tab === 'Overview' && (
        <div className="cc-cols side">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
            <div className="cc-cols c4">
              <VitalTile icon={<HeartPulse size={14} color="var(--cc-heart)" />} label="Heart rate" value={v?.heartRate} unit="bpm" color={v?.heartRate && (v.heartRate > 100 || v.heartRate < 50) ? 'var(--cc-high)' : undefined} sub={v ? sourceLabel(v.source) : '—'} />
              <VitalTile icon={<Activity size={14} color="var(--cc-teal)" />} label="Pulse" value={v?.pulse} unit="bpm" sub={v?.hrv ? `HRV ${v.hrv} ms` : ''} />
              <VitalTile icon={<Gauge size={14} color="var(--cc-primary)" />} label="Blood pressure" value={v?.systolic ? `${v.systolic}/${v.diastolic}` : undefined} unit="mmHg" color={v?.systolic && v.systolic >= 140 ? 'var(--cc-high)' : undefined} />
              <VitalTile icon={<Droplet size={14} color="var(--cc-primary)" />} label="SpO₂" value={v?.spo2} unit="%" color={v?.spo2 && v.spo2 < 94 ? 'var(--cc-high)' : undefined} />
            </div>
            <Card
              title={<>ECG — Lead II<InfoHint text="Standard ECG paper: each small square is 0.04 s wide and 0.1 mV tall. When the patient streams from the simulator, the recorded strip is shown; otherwise the trace is drawn from their heart rate, ST and QTc values." /></>}
              sub={lastStrip ? `Strip recorded ${fmtDateTime(lastStrip.recordedAt)} from ${sourceLabel(lastStrip.source)}${isLive ? ' · updating live' : ''}` : 'Rendered from the patient’s heart rate, ST and QTc values'}
              actions={v?.qtc ? <span className="muted mono" style={{ fontSize: 12 }}>QTc {v.qtc} ms · ST {v.stSegment ?? 0} mV</span> : null}
            >
              <EcgMonitor heartRate={v?.heartRate || 72} stSegment={v?.stSegment} qtInterval={v?.qtc} strip={lastStrip?.ecgStrip} height={220} />
            </Card>
            <Card title="Vitals trend" sub={`${data.vitals.length} readings`}><VitalsChart vitals={data.vitals} /></Card>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <RiskPanel risk={data.risk} />
            <Card title="Latest reports" actions={<button className="cc-btn ghost sm" onClick={() => setTab('Reports & extracted data')}>All</button>}>
              {data.reports.length ? <ReportList reports={data.reports.slice(0, 3)} /> : <span className="muted">No reports uploaded.</span>}
            </Card>
          </div>
        </div>
      )}

      {tab === 'Reports & extracted data' && (
        <div className="cc-cols side">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
            {data.reports.length === 0 && <Card><Empty icon={<FileText size={26} />} title="No reports yet" /></Card>}
            {data.reports.map((r) => (
              <Card key={r.id} title={r.fileName} sub={`Uploaded ${fmtDateTime(r.createdAt)} by ${r.uploadedByRole} · report date ${r.reportDate}${r.facilityName ? ` · ${r.facilityName}` : ''}`}>
                <ReportHeader report={r} />
                <div style={{ marginTop: 12 }}><GroupedData report={r} /></div>
              </Card>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {canWrite && <Card title="Upload a report for this patient"><ReportUploader patientId={data.patient.id} onUploaded={() => load()} /></Card>}
            <Card title="All files"><ReportList reports={data.reports} /></Card>
          </div>
        </div>
      )}

      {tab === 'Vitals history' && (
        <>
          <Card title="Trends"><VitalsChart vitals={data.vitals} maxPoints={500} /></Card>
          <Card title="Readings" sub="Newest first" bodyClass="cc-table-wrap">
            <table className="cc-table">
              <thead><tr><th>Time</th><th>Source</th><th>HR</th><th>Pulse</th><th>BP</th><th>SpO₂</th><th>HRV</th><th>ST (mV)</th><th>QTc</th></tr></thead>
              <tbody>
                {[...data.vitals].reverse().slice(0, 100).map((x) => (
                  <tr key={x.id}>
                    <td>{fmtDateTime(x.recordedAt)}</td><td><Badge kind="neutral">{sourceLabel(x.source)}</Badge></td>
                    <td className="num">{x.heartRate ?? '—'}</td><td className="num">{x.pulse ?? '—'}</td>
                    <td className="num">{x.systolic ? `${x.systolic}/${x.diastolic}` : '—'}</td><td className="num">{x.spo2 ?? '—'}</td>
                    <td className="num">{x.hrv ?? '—'}</td><td className="num">{x.stSegment ?? '—'}</td><td className="num">{x.qtc ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {tab === 'Notes' && <NotesTab data={data} canWrite={canWrite} onAdded={load} />}

      {tab === 'Risk inputs' && (
        <>
          <RiskExplain risk={data.risk} />
          <Card title="Values used by the risk engine" sub="Newest source wins: live vitals → reports → health profile" bodyClass="cc-table-wrap">
            <table className="cc-table">
              <thead><tr><th>Variable</th><th>Value</th><th>Source</th></tr></thead>
              <tbody>
                {Object.entries(data.risk.inputs).filter(([k]) => k !== 'sources').map(([k, val]) => (
                  <tr key={k}><td>{k}</td><td className="num">{String(val)}</td><td className="muted">{data.risk.inputs.sources[k]}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}

function NotesTab({ data, canWrite, onAdded }: { data: PatientDetail; canWrite: boolean; onAdded: () => void }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState('Clinical note');
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api(`/patients/${data.patient.id}/notes`, { body: { text, category } });
      setText('');
      onAdded();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="cc-cols c2" style={{ alignItems: 'start' }}>
      {canWrite && (
        <Card title="Add note" sub="Visible to the patient and the admin">
          {err && <div className="cc-error">{err}</div>}
          <form onSubmit={submit}>
            <div className="cc-field"><label>Type</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {['Clinical note', 'Prescription', 'Advice', 'Follow-up', 'Referral'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="cc-field"><label>Note</label><textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Findings, advice, medicines, next tests…" /></div>
            <button className="cc-btn" disabled={!text.trim()}><Send size={14} />Save note</button>
          </form>
        </Card>
      )}
      <Card title="Notes history">
        {data.notes.length === 0 && <span className="muted">No notes yet.</span>}
        {data.notes.map((n) => (
          <div className="cc-note" key={n.id}><div className="meta">{n.doctorName} · {fmtDate(n.createdAt)} · <Badge kind="info">{n.category}</Badge></div><p>{n.text}</p></div>
        ))}
      </Card>
    </div>
  );
}
