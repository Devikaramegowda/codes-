/**
 * Clinical Workbench = the original CAD Risk Simulator (all earlier work:
 * sensor pipeline, INTERHEART/WHO engine, EchoNext CNN, scenarios, patient
 * report + PDF export, AI explanations, healthy tips …).
 *
 *   #/workbench/<patientId>[/<page>]  – loaded with a real patient's data
 *   #/workbench/lab[/<page>]          – free simulator (doctors & admins)
 *
 * Reports uploaded inside the simulator for a real patient are also saved to
 * that patient's record.
 */
import { useEffect, useState } from 'react';
import App from '../../App';
import { useSimStore, type ReportFields, type UploadedReport } from '../../store/simStore';
import { reportSyncHook } from '../../services/reportParser';
import { api, type PatientDetail } from '../api';
import { navigate, useSession, homeFor } from '../session';
import { Loading } from '../components/ui';
import { useWorkbenchContext } from '../workbenchContext';

/** Simulator pages a patient sees (the technical/research pages are for clinicians). */
export const PATIENT_PAGES = ['landing', 'dashboard', 'waveforms', 'labreport', 'report', 'healthytip', 'info'];

function ageRange(age?: number) {
  if (!age) return undefined;
  if (age < 30) return '<30';
  if (age < 40) return '30-39';
  if (age < 50) return '40-49';
  if (age < 60) return '50-59';
  if (age < 70) return '60-69';
  if (age < 80) return '70-79';
  return '80+';
}

function loadPatientIntoSimulator(d: PatientDetail) {
  const st = useSimStore.getState();
  st.clearReport();
  st.applyProfile('healthy-baseline');
  const p = d.patient.patientProfile || {};
  // merge reports: newest value of each field wins
  const fields: ReportFields = {};
  for (const r of [...d.reports].reverse()) Object.assign(fields, (r as any).fields || {});
  for (const r of [...d.reports].reverse()) {
    for (const g of r.groups) for (const it of g.items) {
      if (it.key && typeof it.numeric === 'number' && (fields as any)[it.key] === undefined) (fields as any)[it.key] = it.numeric;
    }
  }
  const v = d.vitals[d.vitals.length - 1];
  st.setPatientProfile({
    name: d.patient.name,
    ...(ageRange(p.age) ? { ageRange: ageRange(p.age)! } : {}),
    ...(p.sex ? { sex: p.sex } : {}),
    ...(p.heightCm ? { height: p.heightCm } : {}),
    ...(p.weightKg ? { weight: p.weightKg } : {}),
    ...(p.smoking ? { smoking: p.smoking } : {}),
    ...(p.activity ? { activity: p.activity } : {}),
    diabetes: !!p.diabetes,
    familyHistoryCAD: !!p.familyHistoryCAD,
    priorCVD: !!p.priorStroke,
    hypertensionHistory: !!p.hypertension,
    ...(p.chestPain ? { chestPain: p.chestPain } : {}),
    dyspnea: !!p.dyspnea,
  } as any);
  // report values first, then the newest live vitals on top
  if (Object.keys(fields).length) {
    st.setReportFields(fields);
    // Tell the original pages (Patient Overview, Patient Report …) that report data is loaded.
    const uploaded: UploadedReport[] = d.reports.map((r) => ({
      id: r.id,
      fileName: r.fileName,
      timestamp: r.createdAt,
      fileUrl: '',
      fileType: /\.pdf$/i.test(r.fileName) ? 'pdf' : /\.(png|jpe?g|webp)$/i.test(r.fileName) ? 'image' : 'text',
      reportDate: r.reportDate,
      facilityName: r.facilityName,
      extractedFields: (r as any).fields,
      extractedCount: r.parameterCount,
      parameterDetails: (r as any).parameterDetails,
      status: 'applied',
      patientName: d.patient.name,
      analysisProgress: 100,
      analysisStatusText: `Loaded from ${d.patient.name}'s record`,
    }));
    st.setUploadedReports(uploaded);
    st.setUploadedReport({ ...uploaded[0], fileName: d.reports.length > 1 ? `${d.reports.length} reports from the patient record` : uploaded[0].fileName, extractedFields: fields, extractedCount: Object.keys(fields).length });
  }
  const hr = v?.heartRate ?? fields.heartRate;
  const sys = v?.systolic ?? fields.systolic;
  const dia = v?.diastolic ?? fields.diastolic;
  st.setParams({ ...(hr ? { heartRate: hr } : {}), ...(sys ? { systolic: sys } : {}), ...(dia ? { diastolic: dia } : {}), ...(v?.stSegment !== undefined ? { stSegment: v.stSegment } : {}), ...(v?.hrv ? { hrv: v.hrv } : {}) });
  if (sys) st.setBPMode('manual');
}

export function Workbench({ patientId, page }: { patientId: string; page?: string }) {
  const user = useSession((s) => s.user)!;
  const isLab = patientId === 'lab';
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    const ctx = useWorkbenchContext.getState();
    ctx.set({ active: true, allowedNav: user.role === 'patient' ? PATIENT_PAGES : null, hideScenarioBar: user.role === 'patient' || !isLab });
    if (!isLab) {
      reportSyncHook.fn = async (file, result) => {
        const form = new FormData();
        form.append('file', file);
        form.append('payload', JSON.stringify({
          patientId, rawText: result.rawText, fields: result.fields, parameterDetails: result.parameterDetails,
          patientName: result.patientName, reportDate: result.reportDate, facilityName: result.facilityName,
          pagesProcessed: result.pagesProcessed, ocrEngine: 'Tesseract.js / PDF.js (Clinical Workbench)',
        }));
        await api('/reports', { form });
        setSaved(`“${file.name}” saved to ${user.role === 'patient' ? 'your' : 'the patient’s'} record`);
        setTimeout(() => setSaved(''), 6000);
      };
    }
    return () => {
      reportSyncHook.fn = null;
      useWorkbenchContext.getState().set({ active: false, allowedNav: null, hideScenarioBar: false });
    };
  }, [patientId, isLab, user.role]);

  useEffect(() => {
    setReady(false);
    if (isLab) {
      const st = useSimStore.getState();
      st.clearReport();
      st.applyProfile('healthy-baseline');
      setName('Simulator lab (no patient)');
      setReady(true);
      return;
    }
    api<PatientDetail>(`/patients/${patientId}`).then((d) => {
      loadPatientIntoSimulator(d);
      setName(d.patient.name);
      setReady(true);
    }).catch((e) => setError(e.message));
  }, [patientId, isLab]);

  const back = () => {
    if (isLab || user.role === 'patient') return navigate(homeFor(user.role));
    navigate(user.role === 'admin' ? `/admin/patient/${patientId}` : `/doctor/patient/${patientId}`);
  };

  if (error) return <div className="cc" style={{ padding: 40 }}><div className="cc-error">{error}</div><button className="cc-btn" onClick={back}>Back</button></div>;
  if (!ready) return <div className="cc"><Loading label={isLab ? 'Starting the simulator…' : 'Loading patient data into the detailed analysis…'} /></div>;
  return (
    <>
      <App key={`${patientId}-${page || ''}`} initialNav={page || (user.role === 'patient' ? 'landing' : 'dashboard')} embedded />
      <div className="cc-wb-bar" role="status">
        <span>{user.role === 'patient' ? 'Detailed analysis' : isLab ? 'Simulator lab' : 'Clinical Workbench'} · {name}</span>
        {saved && <span style={{ color: '#9fe3c1', fontWeight: 500 }}>✓ {saved}</span>}
        <button onClick={back}>{isLab || user.role === 'patient' ? 'Back to portal' : 'Back to patient'}</button>
      </div>
    </>
  );
}
