/**
 * Seeds the database on first start:
 *   • one admin account (credentials from .env or the defaults below)
 *   • two demo doctors
 *   • eight demo patients whose clinical values are REAL rows from the Kaggle
 *     Framingham dataset (see server/ml/seed_rows.json — row numbers are kept),
 *     with a short vitals history so the charts are not empty.
 *
 * Run manually with:  npm run seed   (skips if users already exist;
 *                     delete the server/data folder to start fresh)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, newId, now, audit } from './db.js';
import { hashPassword } from './auth.js';
import { classifyReport, buildGroupedData } from './reportAnalyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEMO = {
  admin: { email: process.env.ADMIN_EMAIL || 'admin@cardiocare.in', password: process.env.ADMIN_PASSWORD || 'Admin@123' },
  doctorPassword: 'Doctor@123',
  patientPassword: 'Patient@123',
};

// Fictional demo names; picked to match the sex recorded in the dataset row.
const NAMES = {
  male: ['Suresh Kumar', 'Ravi Patil', 'Arjun Desai', 'Manoj Gowda', 'Imran Khan', 'Prakash Hegde', 'Naveen Joshi', 'Kiran Naik'],
  female: ['Lakshmi Narayan', 'Meena Iyer', 'Kavya Reddy', 'Fatima Shaikh', 'Asha Kulkarni', 'Divya Menon', 'Rekha Bhat', 'Sunita Rao'],
};

function rand(seed) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function seedIfEmpty({ force = false } = {}) {
  if (!db.isEmpty() && !force) return false;

  const t = now();
  const admin = {
    id: newId('usr'), role: 'admin', name: 'System Administrator', email: DEMO.admin.email.toLowerCase(),
    passwordHash: hashPassword(DEMO.admin.password), phone: '', active: true, createdAt: t,
  };
  const doctors = [
    { name: 'Dr. Ananya Rao', email: 'ananya.rao@cardiocare.in', specialization: 'Interventional Cardiology', hospital: 'CardioCare Heart Centre, Bengaluru', licenseNo: 'KMC-48213' },
    { name: 'Dr. Vikram Shetty', email: 'vikram.shetty@cardiocare.in', specialization: 'Preventive Cardiology', hospital: 'CardioCare Heart Centre, Bengaluru', licenseNo: 'KMC-51877' },
  ].map((d) => ({
    id: newId('usr'), role: 'doctor', name: d.name, email: d.email, passwordHash: hashPassword(DEMO.doctorPassword),
    phone: '', active: true, createdAt: t,
    doctorProfile: { specialization: d.specialization, hospital: d.hospital, licenseNo: d.licenseNo },
  }));

  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'ml', 'seed_rows.json'), 'utf8'));
  const patients = [];
  const reports = [];
  const vitals = [];
  const used = { male: 0, female: 0 };

  rows.forEach((r, i) => {
    const sex = r.male === 1 ? 'male' : 'female';
    const name = NAMES[sex][used[sex]++ % NAMES[sex].length];
    const doctor = doctors[i % 2];
    const id = newId('usr');
    const email = name.toLowerCase().replace(/\s+/g, '.') + '@example.com';
    const heightCm = sex === 'male' ? 170 : 158;
    const weightKg = Number((r.BMI * (heightCm / 100) ** 2).toFixed(1));
    patients.push({
      id, role: 'patient', name, email, passwordHash: hashPassword(DEMO.patientPassword), phone: '', active: true, createdAt: t,
      patientProfile: {
        age: r.age, sex, heightCm, weightKg,
        smoking: r.currentSmoker === 1 ? 'current' : 'never', cigsPerDay: r.cigsPerDay,
        diabetes: r.diabetes === 1, hypertension: r.prevalentHyp === 1, bpMeds: r.BPMeds === 1,
        priorStroke: r.prevalentStroke === 1, familyHistoryCAD: false, chestPain: 'none', exerciseAngina: false,
        assignedDoctorId: doctor.id,
        datasetSource: `Kaggle Framingham dataset, row ${r.rowIndex} (actual outcome TenYearCHD=${r.TenYearCHD})`,
      },
    });

    const rawText = [
      'DATASET RECORD — Kaggle Framingham Heart Study',
      `Source row: ${r.rowIndex}`,
      'LIPID PROFILE',
      `Total Cholesterol   ${r.totChol}   mg/dL   0 - 200`,
      'BLOOD SUGAR',
      `Fasting Blood Glucose   ${r.glucose}   mg/dL   70 - 100`,
      'VITALS',
      `Blood Pressure: ${Math.round(r.sysBP)}/${Math.round(r.diaBP)} mmHg`,
      `Heart Rate   ${r.heartRate}   bpm   60 - 100`,
      `BMI   ${r.BMI}   kg/m2   18.5 - 24.9`,
    ].join('\n');
    const fields = { totalCholesterol: r.totChol, fastingGlucose: r.glucose, systolic: Math.round(r.sysBP), diastolic: Math.round(r.diaBP), heartRate: r.heartRate, bmi: r.BMI };
    const classification = classifyReport(rawText, fields);
    const grouped = buildGroupedData({ rawText, fields, reportDate: t.slice(0, 10), facilityName: 'Kaggle Framingham dataset' });
    reports.push({
      id: newId('rep'), patientId: id, uploadedBy: id, uploadedByRole: 'system', fileName: `framingham_row_${r.rowIndex}.txt`,
      storedFile: null, mimeType: 'text/plain', size: rawText.length, reportDate: t.slice(0, 10), facilityName: 'Kaggle Framingham dataset',
      rawText, fields, classification, groups: grouped.groups, parameterCount: grouped.parameterCount, abnormalCount: grouped.abnormalCount,
      ocrEngine: 'dataset import', createdAt: t,
    });

    // 10 days of vitals around the dataset's resting HR and BP
    const rnd = rand(r.rowIndex + 7);
    for (let d = 9; d >= 0; d--) {
      const at = new Date(Date.now() - d * 24 * 3600 * 1000 - Math.round(rnd() * 6) * 3600 * 1000).toISOString();
      const hr = Math.round(r.heartRate + (rnd() - 0.5) * 10);
      vitals.push({
        id: newId('vit'), patientId: id, source: 'dataset-seed', heartRate: hr, pulse: hr + Math.round((rnd() - 0.5) * 2),
        spo2: Math.round(96 + rnd() * 3), systolic: Math.round(r.sysBP + (rnd() - 0.5) * 12), diastolic: Math.round(r.diaBP + (rnd() - 0.5) * 8),
        hrv: Math.round(30 + rnd() * 30), stSegment: 0, qtc: Math.round(400 + rnd() * 30), recordedAt: at, enteredBy: 'system',
      });
    }
  });

  db.insertMany('users', [admin, ...doctors, ...patients]);
  db.insertMany('reports', reports);
  db.insertMany('vitals', vitals);
  audit(null, 'seed', 'database', `Seeded 1 admin, ${doctors.length} doctors, ${patients.length} patients from Kaggle Framingham rows`);
  console.log(`[seed] admin: ${DEMO.admin.email} / ${DEMO.admin.password}`);
  console.log(`[seed] doctors: ${doctors.map((d) => d.email).join(', ')} / ${DEMO.doctorPassword}`);
  console.log(`[seed] patients: ${patients.map((p) => p.email).join(', ')} / ${DEMO.patientPassword}`);
  return true;
}

// `node server/seed.js` (or `npm run seed`)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const created = seedIfEmpty();
  if (!created) console.log('[seed] Database already has users — nothing to do. Delete server/data/ to start fresh.');
}
