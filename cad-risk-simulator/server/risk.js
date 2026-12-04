/**
 * CAD Early-Prediction Risk Engine (server side)
 * ==============================================
 * Combines three independent views of the patient into one 0–100 cardio risk
 * score that the doctor sees, and keeps every part explainable:
 *
 *   A. Framingham ML model   – logistic regression trained on the Kaggle
 *                              Framingham dataset → 10-year CHD probability.
 *   B. UCI ML model          – logistic regression trained on the Kaggle UCI
 *                              (Cleveland) dataset → probability of CAD from
 *                              ECG / exercise test features.
 *   C. Clinical biomarker    – guideline thresholds (ESC/ACC/AHA) for LDL, ApoB,
 *      score                   Lp(a), hs-CRP, HbA1c, CAC, stenosis, BP, vitals.
 *
 * Inputs come from (newest first): latest real-time vitals → uploaded reports
 * → the patient's own profile form. Missing model inputs are filled with the
 * dataset median and listed as "imputed" so the doctor knows what is missing.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyValuesFromGroups } from './reportAnalyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MODELS = JSON.parse(fs.readFileSync(path.join(__dirname, 'ml', 'models.json'), 'utf8')).models;

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Evaluate an exported logistic regression. */
export function predictLogReg(model, input) {
  const imputed = [];
  const contributions = [];
  let z = model.intercept;
  model.features.forEach((f, i) => {
    let v = input[f];
    if (!isNum(v)) {
      v = model.medians[f];
      imputed.push(f);
    }
    const zf = ((v - model.mean[i]) / model.scale[i]) * model.coef[i];
    z += zf;
    contributions.push({ feature: f, value: v, effect: Number(zf.toFixed(3)), imputed: !isNum(input[f]) });
  });
  return {
    probability: sigmoid(z),
    imputed,
    contributions: contributions.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)),
  };
}

/**
 * Collect the most recent value of every clinical variable for a patient.
 * Priority: live vitals (≤ 24h) > newest report > older report > profile form.
 */
export function collectPatientData(patient, reports = [], vitals = []) {
  const p = patient.patientProfile || {};
  const data = { sources: {} };
  const set = (k, v, src) => {
    if (v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return;
    if (data[k] === undefined) {
      data[k] = v;
      data.sources[k] = src;
    }
  };

  // 1. latest vitals (real-time)
  const sortedVitals = [...vitals].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const latest = sortedVitals[0];
  if (latest && Date.now() - new Date(latest.recordedAt).getTime() < 24 * 3600 * 1000) {
    set('heartRate', latest.heartRate, `live ${latest.source}`);
    set('systolic', latest.systolic, `live ${latest.source}`);
    set('diastolic', latest.diastolic, `live ${latest.source}`);
    set('spo2', latest.spo2, `live ${latest.source}`);
    set('stSegmentMv', latest.stSegment, `live ${latest.source}`);
    set('qtc', latest.qtc, `live ${latest.source}`);
    set('hrv', latest.hrv, `live ${latest.source}`);
  }

  // 2. reports, newest first
  const sortedReports = [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const r of sortedReports) {
    const kv = { ...keyValuesFromGroups(r.groups), ...(r.fields || {}) };
    const src = `report: ${r.fileName}`;
    for (const [k, v] of Object.entries(kv)) {
      if (['patientName', 'patientId', 'plaqueLocation'].includes(k)) continue;
      set(k, v, src);
    }
  }

  // 3. older vitals as fallback
  if (latest) {
    set('heartRate', latest.heartRate, `vitals ${latest.recordedAt.slice(0, 10)}`);
    set('systolic', latest.systolic, `vitals ${latest.recordedAt.slice(0, 10)}`);
    set('diastolic', latest.diastolic, `vitals ${latest.recordedAt.slice(0, 10)}`);
  }

  // 4. profile form
  set('age', p.age, 'profile');
  set('sex', p.sex, 'profile');
  if (p.heightCm && p.weightKg) set('bmi', Number((p.weightKg / (p.heightCm / 100) ** 2).toFixed(1)), 'profile');
  set('smoking', p.smoking, 'profile');
  set('cigsPerDay', p.cigsPerDay, 'profile');
  set('diabetes', p.diabetes, 'profile');
  set('hypertension', p.hypertension, 'profile');
  set('bpMeds', p.bpMeds, 'profile');
  set('priorStroke', p.priorStroke, 'profile');
  set('familyHistoryCAD', p.familyHistoryCAD, 'profile');
  set('chestPain', p.chestPain, 'profile');
  set('exerciseAngina', p.exerciseAngina, 'profile');
  set('totalCholesterol', p.totalCholesterol, 'profile');
  set('fastingGlucose', p.glucose, 'profile');
  set('systolic', p.systolic, 'profile');
  set('diastolic', p.diastolic, 'profile');
  set('heartRate', p.restingHeartRate, 'profile');
  return data;
}

function biomarkerScore(d) {
  // Each rule: [points if met, label]. Max ≈ 100.
  const rules = [];
  const add = (cond, pts, label, value) => cond && rules.push({ points: pts, label, value });

  add(isNum(d.ldl) && d.ldl >= 190, 14, 'LDL ≥ 190 mg/dL (very high)', d.ldl);
  add(isNum(d.ldl) && d.ldl >= 160 && d.ldl < 190, 10, 'LDL 160–189 mg/dL (high)', d.ldl);
  add(isNum(d.ldl) && d.ldl >= 130 && d.ldl < 160, 5, 'LDL 130–159 mg/dL (borderline)', d.ldl);
  add(!isNum(d.ldl) && isNum(d.totalCholesterol) && d.totalCholesterol >= 240, 8, 'Total cholesterol ≥ 240 mg/dL', d.totalCholesterol);
  add(isNum(d.hdl) && d.hdl < 40, 6, 'HDL < 40 mg/dL (low)', d.hdl);
  add(isNum(d.triglycerides) && d.triglycerides >= 200, 4, 'Triglycerides ≥ 200 mg/dL', d.triglycerides);
  add(isNum(d.apoB) && d.apoB >= 130, 8, 'ApoB ≥ 130 mg/dL', d.apoB);
  add(isNum(d.lpa) && d.lpa >= 50, 7, 'Lp(a) ≥ 50 mg/dL (genetic risk)', d.lpa);
  add(isNum(d.hsCRP) && d.hsCRP > 3, 6, 'hs-CRP > 3 mg/L (vascular inflammation)', d.hsCRP);
  add(isNum(d.hba1c) && d.hba1c >= 6.5, 8, 'HbA1c ≥ 6.5 % (diabetes range)', d.hba1c);
  add(isNum(d.hba1c) && d.hba1c >= 5.7 && d.hba1c < 6.5, 4, 'HbA1c 5.7–6.4 % (prediabetes)', d.hba1c);
  add(!isNum(d.hba1c) && isNum(d.fastingGlucose) && d.fastingGlucose >= 126, 7, 'Fasting glucose ≥ 126 mg/dL', d.fastingGlucose);
  add(isNum(d.systolic) && (d.systolic >= 140 || d.diastolic >= 90), 8, 'BP ≥ 140/90 mmHg (stage 2)', `${d.systolic}/${d.diastolic}`);
  add(isNum(d.systolic) && d.systolic >= 130 && d.systolic < 140 && !(d.diastolic >= 90), 4, 'BP 130–139 systolic (stage 1)', `${d.systolic}/${d.diastolic}`);
  add(isNum(d.cac) && d.cac >= 400, 18, 'CAC ≥ 400 (extensive calcified plaque)', d.cac);
  add(isNum(d.cac) && d.cac >= 100 && d.cac < 400, 12, 'CAC 100–399', d.cac);
  add(isNum(d.cac) && d.cac > 0 && d.cac < 100, 6, 'CAC 1–99', d.cac);
  add(isNum(d.stenosisPercent) && d.stenosisPercent >= 70, 16, 'Stenosis ≥ 70 % (severe)', `${d.stenosisPercent}%`);
  add(typeof d.stenosisSeverity === 'string' && /severe/i.test(d.stenosisSeverity) && !isNum(d.stenosisPercent), 16, 'Severe coronary stenosis', d.stenosisSeverity);
  add(typeof d.stenosisSeverity === 'string' && /moderate/i.test(d.stenosisSeverity), 10, 'Moderate coronary stenosis', d.stenosisSeverity);
  add(!!d.vesselDisease, 14, d.vesselDisease, d.vesselDisease);
  add(isNum(d.fai) && d.fai > -70.1, 8, 'FAI > −70.1 HU (coronary inflammation)', d.fai);
  add(d.tmtPositive === true, 14, 'TMT positive for inducible ischaemia', 'positive');
  add(d.stDepressionReported === true || (isNum(d.stDepression) && d.stDepression >= 1) || (isNum(d.stSegmentMv) && d.stSegmentMv <= -0.1), 10, 'ST-segment depression', d.stDepression ?? d.stSegmentMv ?? 'reported');
  add(isNum(d.lvef) && d.lvef < 50, 8, 'LVEF < 50 %', `${d.lvef}%`);
  add(d.smoking === 'current', 8, 'Current smoker', 'yes');
  add(d.familyHistoryCAD === true, 5, 'Family history of premature CAD', 'yes');
  add(d.chestPain === 'typical', 8, 'Typical angina symptoms', 'typical');
  add(isNum(d.heartRate) && (d.heartRate > 100 || d.heartRate < 50), 3, 'Resting heart rate out of range', d.heartRate);
  add(isNum(d.spo2) && d.spo2 < 94, 3, 'SpO₂ < 94 %', d.spo2);
  add(isNum(d.bmi) && d.bmi >= 30, 4, 'BMI ≥ 30 (obesity)', d.bmi);

  const raw = rules.reduce((a, r) => a + r.points, 0);
  return { score: clamp(Math.round(raw * 100 / 80), 0, 100), factors: rules.sort((a, b) => b.points - a.points) };
}

export function computeRisk(patient, reports = [], vitals = []) {
  const d = collectPatientData(patient, reports, vitals);
  const male = d.sex === 'male' ? 1 : d.sex === 'female' ? 0 : undefined;
  const currentSmoker = d.smoking === 'current' ? 1 : d.smoking ? 0 : undefined;
  const glucose = isNum(d.fastingGlucose) ? d.fastingGlucose : undefined;
  const diabetes = d.diabetes === true || (isNum(d.hba1c) && d.hba1c >= 6.5) || (isNum(glucose) && glucose >= 126) ? 1 : d.diabetes === false ? 0 : undefined;
  const chol = isNum(d.totalCholesterol) ? d.totalCholesterol : undefined;

  // A. Framingham model
  const fram = predictLogReg(MODELS.framingham, {
    male,
    age: d.age,
    currentSmoker,
    cigsPerDay: currentSmoker === 0 ? 0 : d.cigsPerDay,
    BPMeds: d.bpMeds === true ? 1 : d.bpMeds === false ? 0 : undefined,
    prevalentStroke: d.priorStroke === true ? 1 : d.priorStroke === false ? 0 : undefined,
    prevalentHyp: d.hypertension === true || (isNum(d.systolic) && d.systolic >= 140) ? 1 : d.hypertension === false ? 0 : undefined,
    diabetes,
    totChol: chol,
    sysBP: d.systolic,
    diaBP: d.diastolic,
    BMI: d.bmi,
    heartRate: d.heartRate,
    glucose,
  });

  // B. UCI model (ECG / exercise features)
  const restecg = d.ecgAbnormal || (isNum(d.stSegmentMv) && Math.abs(d.stSegmentMv) >= 0.05) || d.stDepressionReported ? 1 : undefined;
  const uci = predictLogReg(MODELS.uci, {
    age: d.age,
    sex: male,
    trestbps: d.systolic,
    chol,
    fbs: isNum(glucose) ? (glucose > 120 ? 1 : 0) : undefined,
    restecg,
    thalach: d.maxHeartRate,
    exang: d.exerciseAngina === true ? 1 : d.exerciseAngina === false ? 0 : undefined,
    oldpeak: isNum(d.stDepression) ? d.stDepression : undefined,
  });

  // C. Biomarker score
  const bio = biomarkerScore(d);

  // Composite. The 10-year Framingham probability is put on the same 0–100
  // scale with 30 % 10-year risk = 100 (≥ 20 % is "high" in guidelines).
  const framIndex = clamp((fram.probability / 0.30) * 100, 0, 100);
  const uciIndex = uci.probability * 100;
  const uciCoverage = 1 - uci.imputed.length / MODELS.uci.features.length;
  const framCoverage = 1 - fram.imputed.length / MODELS.framingham.features.length;
  const bioWeight = bio.factors.length ? 0.4 : 0.2;
  const w = { framingham: 0.4 * Math.max(0.25, framCoverage), uci: 0.25 * Math.max(0.15, uciCoverage), biomarker: bioWeight };
  const wSum = w.framingham + w.uci + w.biomarker;
  const composite = Math.round((framIndex * w.framingham + uciIndex * w.uci + bio.score * w.biomarker) / wSum);

  const band = composite >= 75 ? 'Very High' : composite >= 55 ? 'High' : composite >= 30 ? 'Moderate' : 'Low';

  const alerts = [];
  if (isNum(d.ldl) && d.ldl >= 190) alerts.push('LDL ≥ 190 mg/dL — consider familial hypercholesterolaemia work-up.');
  if (isNum(d.cac) && d.cac >= 400) alerts.push(`CAC score ${d.cac} — extensive coronary calcification.`);
  if ((isNum(d.stenosisPercent) && d.stenosisPercent >= 70) || /severe/i.test(String(d.stenosisSeverity || ''))) alerts.push('Severe coronary stenosis reported — urgent cardiology review.');
  if (d.tmtPositive) alerts.push('Stress test positive for inducible ischaemia.');
  if (isNum(d.systolic) && d.systolic >= 180) alerts.push(`Very high blood pressure ${d.systolic}/${d.diastolic} mmHg.`);
  if (isNum(d.heartRate) && d.heartRate > 120) alerts.push(`Tachycardia: heart rate ${d.heartRate} bpm.`);
  if (isNum(d.spo2) && d.spo2 < 92) alerts.push(`Low oxygen saturation ${d.spo2} %.`);
  if (isNum(d.stSegmentMv) && d.stSegmentMv <= -0.1) alerts.push('Live ECG shows ST depression ≥ 1 mm.');

  const missing = [];
  if (!isNum(d.ldl) && !isNum(d.totalCholesterol)) missing.push('Lipid profile');
  if (!isNum(d.hba1c) && !isNum(d.fastingGlucose)) missing.push('Blood sugar / HbA1c');
  if (!isNum(d.age)) missing.push('Age (patient profile)');
  if (!isNum(d.systolic)) missing.push('Blood pressure');
  if (!isNum(d.maxHeartRate) && !isNum(d.stDepression)) missing.push('ECG / TMT report (for the UCI model)');
  if (!isNum(d.cac)) missing.push('CT calcium score (optional)');

  return {
    score: composite,
    band,
    computedAt: new Date().toISOString(),
    components: {
      framingham: {
        label: '10-year CHD probability (Framingham ML model)',
        probability: Number((fram.probability * 100).toFixed(1)),
        index: Math.round(framIndex),
        weight: Number((w.framingham / wSum).toFixed(2)),
        imputed: fram.imputed,
        contributions: fram.contributions.slice(0, 6),
        auc: MODELS.framingham.metrics.auc,
      },
      uci: {
        label: 'Probability of CAD from ECG/exercise features (UCI ML model)',
        probability: Number((uci.probability * 100).toFixed(1)),
        index: Math.round(uciIndex),
        weight: Number((w.uci / wSum).toFixed(2)),
        imputed: uci.imputed,
        contributions: uci.contributions.slice(0, 6),
        auc: MODELS.uci.metrics.auc,
      },
      biomarker: {
        label: 'Clinical biomarker score (guideline thresholds)',
        index: bio.score,
        weight: Number((w.biomarker / wSum).toFixed(2)),
        factors: bio.factors,
      },
    },
    inputs: d,
    alerts,
    missing,
  };
}
