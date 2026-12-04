/**
 * Plain-language helpers that make the portal easier to understand:
 *  • InfoHint        – small ⓘ with an explanation on hover / focus
 *  • RiskMeaning     – what the score means, in everyday words
 *  • GettingStarted  – patient checklist
 *  • RiskLegend      – what Low / Moderate / High / Very High mean
 *  • GuidePage       – "How to use" + where every feature (old and new) lives
 */
import React from 'react';
import { CheckCircle2, Circle, Info } from 'lucide-react';
import type { PatientDetail, RiskResult, Role } from '../api';
import { Badge, Card, RiskBadge } from './ui';
import { featureLabel } from './RiskPanel';

export function InfoHint({ text }: { text: string }) {
  return (
    <span className="cc-hint" tabIndex={0} aria-label={text}>
      <Info size={13} />
      <span className="cc-hint-pop" role="tooltip">{text}</span>
    </span>
  );
}

const MEANING: Record<string, { title: string; text: string; next: string }> = {
  Low: { title: 'Your heart risk is low', text: 'Your reports and readings do not show strong signs of coronary artery disease.', next: 'Keep your healthy habits and check again once a year.' },
  Moderate: { title: 'Some risk factors need attention', text: 'A few values are higher than they should be. Acting now can prevent heart disease later.', next: 'Discuss diet, exercise and medicines with your doctor and re-test in 3–6 months.' },
  High: { title: 'Several risk factors are high', text: 'Your results show a high chance of developing (or having) blocked heart arteries.', next: 'Please see your doctor soon. Your doctor can already see these results.' },
  'Very High': { title: 'Strong warning signs', text: 'Your results show strong signs of coronary artery disease.', next: 'Contact your doctor as soon as possible. If you have chest pain, breathlessness or sweating, go to the nearest emergency room.' },
};

export function RiskMeaning({ risk }: { risk: RiskResult }) {
  const m = MEANING[risk.band] ?? MEANING.Low;
  const reasons = [
    ...risk.components.biomarker.factors.slice(0, 3).map((f) => f.label),
    ...risk.components.framingham.contributions.filter((c) => c.effect > 0.15 && !c.imputed).slice(0, 2).map((c) => `${featureLabel(c.feature)}: ${Number(c.value.toFixed(1))}`),
  ].slice(0, 4);
  return (
    <Card title="What does my score mean?">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <RiskBadge band={risk.band} score={risk.score} />
        <b>{m.title}</b>
      </div>
      <p className="ink2">{m.text}</p>
      {reasons.length > 0 && (
        <>
          <div className="cc-label" style={{ margin: '12px 0 6px' }}>Main reasons</div>
          <ul className="cc-bullets" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </>
      )}
      <div className="cc-info" style={{ marginTop: 12 }}><b>Next step:</b> {m.next}</div>
    </Card>
  );
}

export function GettingStarted({ data }: { data: PatientDetail }) {
  const p = data.patient.patientProfile || {};
  const steps = [
    { done: !!(p.age && p.sex && p.heightCm && p.weightKg && p.smoking), label: 'Complete your health profile', hint: 'Age, sex, height, weight, smoking — the risk models need these.', href: '#/patient/profile' },
    { done: !!data.doctor, label: 'Choose your doctor', hint: 'Only your doctor can see your reports and live readings.', href: '#/patient/profile' },
    { done: data.reports.length > 0, label: 'Upload a medical report', hint: 'Lipid profile, sugar test, ECG, echo, TMT — PDF or photo.', href: '#/patient/reports' },
    { done: data.vitals.some((v) => v.source !== 'dataset-seed'), label: 'Share your heart rate & BP', hint: 'Use a Bluetooth monitor, the wearable simulator or type a reading.', href: '#/patient/live' },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <Card title="Getting started" sub={`${done} of ${steps.length} done — each step makes your risk score more accurate`}>
      <div className="cc-steps">
        {steps.map((s, i) => (
          <a key={i} href={s.href} className={`cc-step${s.done ? ' done' : ''}`}>
            {s.done ? <CheckCircle2 size={20} color="var(--cc-low)" /> : <Circle size={20} color="var(--cc-line-2)" />}
            <span><b>{i + 1}. {s.label}</b><small>{s.hint}</small></span>
          </a>
        ))}
      </div>
    </Card>
  );
}

export function RiskLegend() {
  return (
    <div className="cc-legend">
      <span className="muted">Risk score (0–100):</span>
      <span><RiskBadge band="Low" /> 0–29</span>
      <span><RiskBadge band="Moderate" /> 30–54</span>
      <span><RiskBadge band="High" /> 55–74</span>
      <span><RiskBadge band="Very High" /> 75–100</span>
      <InfoHint text="The score combines the Framingham ML model (10-year heart-disease chance), the UCI ML model (ECG / stress-test signs) and clinical thresholds for cholesterol, sugar, BP, calcium score and more." />
    </div>
  );
}

type Row = [string, string, React.ReactNode];

export function GuidePage({ role, selfId }: { role: Role; selfId?: string }) {
  const steps: Record<Role, [string, string][]> = {
    patient: [
      ['Fill in your health profile', 'Health profile → age, height, weight, smoking, diabetes, BP history, symptoms. Choose your doctor here too.'],
      ['Upload your reports', 'Reports → drop a PDF, a photo of the paper report or a text file. The text is read automatically (OCR), the type of report is detected and all values are arranged in one table. Red values are outside the normal range.'],
      ['Share live readings', 'Live vitals & ECG → pick a source (Bluetooth heart-rate monitor, wearable simulator or manual entry) and press “Share live with my doctor”. Your doctor sees them within seconds.'],
      ['Check your risk', 'My health shows your cardio risk score, what it means and what to do next. Your doctor’s notes also appear there.'],
      ['Explore the detailed analysis', 'Detailed analysis opens the full CAD dashboard (from the original project) with your own data: health overview, live waveforms, lab summary, a printable patient report (PDF) and heart-healthy tips. Its score comes from the original INTERHEART/WHO engine, so it can differ a little from the score on My health.'],
    ],
    doctor: [
      ['Open a patient', 'My patients lists only the patients assigned to you, highest risk first. “Live” means the patient is streaming right now.'],
      ['Review the record', 'Overview: vitals, ECG and the risk score. Reports & extracted data: every report grouped by type with abnormal values flagged. Vitals history: full table and trends.'],
      ['Understand the score', 'Risk inputs shows which values drove the score, which source each value came from and which model inputs were missing.'],
      ['Write notes', 'Notes → add advice, prescriptions or follow-ups. The patient and admin can read them.'],
      ['Deep-dive', 'Open in Clinical Workbench loads the patient into the original simulator (INTERHEART/WHO engine, EchoNext CNN, disease sub-scores, patient report PDF). Its score is the original engine’s, so it can differ a little from the portal score. Reports uploaded there are also saved to the patient record. Simulator lab lets you try scenarios without a patient.'],
    ],
    admin: [
      ['Check the numbers', 'Overview shows how many doctors and patients are registered, reports uploaded, readings and high-risk patients.'],
      ['Manage people', 'Doctors and Patients pages: assign or change a patient’s doctor, deactivate or delete accounts.'],
      ['See every entry', 'Reports & notes lists every report and note; Activity log shows every action by patients, doctors and admins with time.'],
      ['Read any record', 'Click a patient name to open their full record (read-only).'],
    ],
  };
  const wb = (page: string) => (role === 'patient' ? `#/workbench/${selfId}/${page}` : `#/workbench/lab/${page}`);
  const features: Row[] = [
    ['Role-based login (patient / doctor / admin)', 'New', 'Sign-in page dropdown'],
    ['Report upload with OCR, type detection & grouped values', 'New + original extractor', role === 'patient' ? <a href="#/patient/reports">Reports</a> : 'Patient record → Reports'],
    ['Live vitals: Bluetooth HR, wearable simulator, manual', 'New + original sensor pipeline', role === 'patient' ? <a href="#/patient/live">Live vitals & ECG</a> : 'Patient record → Overview'],
    ['ECG graph on ECG paper', 'New (original ECG generator)', 'Live vitals / patient Overview'],
    ['Risk score from Kaggle-trained ML models', 'New', role === 'patient' ? <a href="#/patient">My health</a> : <a href={role === 'doctor' ? '#/doctor/models' : '#/admin/models'}>Datasets & ML models</a>],
    ['CAD dashboard (INTERHEART + WHO chart)', 'Original', <a href={wb('dashboard')}>Open</a>],
    ['Live waveforms (ECG / PPG)', 'Original', <a href={wb('waveforms')}>Open</a>],
    ['Patient overview page', 'Original', <a href={wb('landing')}>Open</a>],
    ['Lab report summary & ApoB panel', 'Original', <a href={wb('labreport')}>Open</a>],
    ['Patient report + PDF download + AI explanations', 'Original', <a href={wb('report')}>Open</a>],
    ['Heart-healthy tips', 'Original', <a href={wb('healthytip')}>Open</a>],
    ...(role !== 'patient' ? ([
      ['Scenario presets (healthy / CAD / other CVD)', 'Original', <a href={wb('scenarios')}>Open</a>],
      ['EchoNext 1D ResNet-34 ECG model', 'Original', <a href={wb('echonext')}>Open</a>],
      ['Risk engine & fusion layers explained', 'Original', <a href={wb('riskengine')}>Open</a>],
      ['Simulation logs & history', 'Original', <a href={wb('simlogs')}>Open</a>],
    ] as Row[]) : []),
    ['Project information', 'Original', <a href={wb('info')}>Open</a>],
  ];
  return (
    <div className="cc-cols c2" style={{ alignItems: 'start' }}>
      <Card title="How to use CardioCare">
        <ol className="cc-guide">
          {steps[role].map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
        </ol>
      </Card>
      <Card title="Where to find every feature" sub="Includes all features from the original CAD Risk Simulator" bodyClass="cc-table-wrap">
        <table className="cc-table">
          <thead><tr><th>Feature</th><th>From</th><th>Where</th></tr></thead>
          <tbody>{features.map(([f, from, where]) => (
            <tr key={f}><td>{f}</td><td><Badge kind={from === 'Original' ? 'neutral' : 'info'}>{from}</Badge></td><td>{where}</td></tr>
          ))}</tbody>
        </table>
      </Card>
    </div>
  );
}
