import { AlertTriangle } from 'lucide-react';
import type { RiskResult } from '../api';
import { Badge, Card, RiskBadge, riskColor } from './ui';
import { InfoHint } from './Help';

const FEATURE_LABELS: Record<string, string> = {
  male: 'Sex (male)', age: 'Age', currentSmoker: 'Current smoker', cigsPerDay: 'Cigarettes / day', BPMeds: 'On BP medicines',
  prevalentStroke: 'Prior stroke', prevalentHyp: 'Hypertension', diabetes: 'Diabetes', totChol: 'Total cholesterol',
  sysBP: 'Systolic BP', diaBP: 'Diastolic BP', BMI: 'BMI', heartRate: 'Heart rate', glucose: 'Glucose',
  sex: 'Sex (male)', trestbps: 'Resting BP', chol: 'Cholesterol', fbs: 'Fasting sugar > 120', restecg: 'Resting ECG abnormal',
  thalach: 'Max heart rate (TMT)', exang: 'Exercise angina', oldpeak: 'ST depression (TMT)',
};
export const featureLabel = (f: string) => FEATURE_LABELS[f] ?? f;

export function RiskGauge({ score, band, size = 168 }: { score: number; band: string; size?: number }) {
  const r = size / 2 - 12;
  const c = Math.PI * r; // half circle
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const color = riskColor(band);
  return (
    <div className="cc-gauge">
      <svg width={size} height={size / 2 + 14} viewBox={`0 0 ${size} ${size / 2 + 14}`} aria-label={`Risk score ${score} of 100, ${band}`}>
        <path d={`M 12 ${size / 2} A ${r} ${r} 0 0 1 ${size - 12} ${size / 2}`} fill="none" stroke="#e7ebf2" strokeWidth="14" strokeLinecap="round" />
        <path d={`M 12 ${size / 2} A ${r} ${r} 0 0 1 ${size - 12} ${size / 2}`} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
        <text x={size / 2} y={size / 2 - 4} textAnchor="middle" fontSize="40" fontWeight="750" fill="#0e1726" style={{ fontVariantNumeric: 'tabular-nums' }}>{score}</text>
        <text x={size / 2} y={size / 2 + 12} textAnchor="middle" fontSize="11" fill="#8390a6">out of 100</text>
      </svg>
      <RiskBadge band={band} />
    </div>
  );
}

function Meter({ value, color }: { value: number; color: string }) {
  return <div className="cc-meter"><span style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: color }} /></div>;
}

export function RiskPanel({ risk, compact }: { risk: RiskResult; compact?: boolean }) {
  const { framingham, uci, biomarker } = risk.components;
  return (
    <Card title="Cardio risk score" sub="Early prediction of coronary artery disease" actions={<Badge kind="info">AI + clinical rules</Badge>}>
      <RiskGauge score={risk.score} band={risk.band} />
      <div className="cc-sep" />
      <div className="cc-comp">
        <div className="t">10-year CHD probability <span className="muted" style={{ fontWeight: 500 }}>· Framingham model</span><InfoHint text="Chance of coronary heart disease within 10 years, learned from 4,240 people in the Framingham Heart Study (Kaggle). Uses age, sex, smoking, BP, cholesterol, sugar, BMI and heart rate." /></div>
        <div className="mono" style={{ fontWeight: 700 }}>{framingham.probability}%</div>
        <Meter value={framingham.index} color="#1c3f7a" />
        <div className="w">Trained on Kaggle Framingham (4,240 people) · AUC {framingham.auc} · weight {Math.round(framingham.weight * 100)}%</div>
      </div>
      <div className="cc-comp">
        <div className="t">CAD probability <span className="muted" style={{ fontWeight: 500 }}>· ECG / TMT model</span><InfoHint text="Chance that the coronary arteries are already narrowed, learned from 303 angiography patients (UCI Cleveland, Kaggle). Most accurate when an ECG or treadmill (TMT) report is uploaded." /></div>
        <div className="mono" style={{ fontWeight: 700 }}>{uci.probability}%</div>
        <Meter value={uci.index} color="#0b7a75" />
        <div className="w">Trained on Kaggle UCI Heart (303 people) · AUC {uci.auc} · weight {Math.round(uci.weight * 100)}%{uci.imputed.length >= 3 ? ' · limited data' : ''}</div>
      </div>
      <div className="cc-comp">
        <div className="t">Clinical biomarker score<InfoHint text="Points for values above guideline limits: LDL, ApoB, Lp(a), hs-CRP, HbA1c, BP, calcium score, stenosis, stress-test result, LVEF, smoking and more." /></div>
        <div className="mono" style={{ fontWeight: 700 }}>{biomarker.index}/100</div>
        <Meter value={biomarker.index} color="#c8102e" />
        <div className="w">LDL, ApoB, Lp(a), hs-CRP, HbA1c, CAC, stenosis, BP, vitals · weight {Math.round(biomarker.weight * 100)}%</div>
      </div>

      {risk.alerts.length > 0 && (
        <>
          <div className="cc-sep" />
          <div className="cc-alert-list">
            {risk.alerts.map((a) => (
              <div className="cc-alert" key={a}><AlertTriangle size={15} style={{ flex: 'none', marginTop: 2 }} />{a}</div>
            ))}
          </div>
        </>
      )}
      {!compact && risk.missing.length > 0 && (
        <>
          <div className="cc-sep" />
          <div className="cc-label" style={{ marginBottom: 6 }}>Upload to improve accuracy</div>
          <div className="cc-pill-list">{risk.missing.map((m) => <Badge key={m} kind="neutral">{m}</Badge>)}</div>
        </>
      )}
    </Card>
  );
}

/** Doctor view: why the score is what it is. */
export function RiskExplain({ risk }: { risk: RiskResult }) {
  const { framingham, uci, biomarker } = risk.components;
  return (
    <div className="cc-cols c3">
      <Card title="Biomarker findings" sub={`${biomarker.factors.length} risk factor(s) found`}>
        {biomarker.factors.length === 0 && <div className="muted">No abnormal biomarker thresholds crossed.</div>}
        {biomarker.factors.map((f) => (
          <div className="cc-split" key={f.label}>
            <span>{f.label}</span>
            <Badge kind={f.points >= 10 ? 'high' : 'borderline'}>+{f.points}</Badge>
          </div>
        ))}
      </Card>
      {[framingham, uci].map((m, i) => (
        <Card key={i} title={i === 0 ? 'Framingham model drivers' : 'ECG / TMT model drivers'} sub="Effect on log-odds (+ raises risk)">
          {m.contributions.map((c) => (
            <div className="cc-split" key={c.feature}>
              <span>{featureLabel(c.feature)} <span className="muted mono">= {Number(c.value.toFixed(2))}</span>{c.imputed && <span className="muted"> (dataset median)</span>}</span>
              <span className="mono" style={{ color: c.effect > 0 ? 'var(--cc-high)' : 'var(--cc-low)', fontWeight: 650 }}>{c.effect > 0 ? '+' : ''}{c.effect.toFixed(2)}</span>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}
