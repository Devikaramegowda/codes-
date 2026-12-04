/**
 * CardioCare CAD — API server
 * ===========================
 * Express REST API for the patient / doctor / admin portal.
 *
 *   npm run server        → API on http://localhost:5050
 *   npm run dev           → API + Vite front end together (Vite proxies /api)
 *   npm run build && npm start → one server that also serves the built site
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { db, newId, now, audit, UPLOAD_DIR } from './db.js';
import { hashPassword, checkPassword, signToken, publicUser, requireAuth, requireRole, canAccessPatient } from './auth.js';
import { classifyReport, buildGroupedData } from './reportAnalyzer.js';
import { computeRisk, MODELS, predictLogReg } from './risk.js';
import { seedIfEmpty } from './seed.js';
import { groqExplainRoute } from './groq.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5050);

if (process.env.SEED_DEMO !== 'false') seedIfEmpty();

const app = express();
app.disable('x-powered-by');
// AI explanations for the Patient Report page (reads its own request body, so it goes before express.json)
app.post('/api/groq/explain', groqExplainRoute);
app.all('/api/groq/explain', (_req, res) => res.status(405).set('Allow', 'POST').json({ success: false, error: 'METHOD_NOT_ALLOWED' }));
app.use(express.json({ limit: '5mb' }));

// ── uploads ────────────────────────────────────────────────────────────────
const ALLOWED = /\.(pdf|png|jpe?g|webp|txt)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${Date.now()}_${newId('f')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED.test(file.originalname)) return cb(null, true);
    const err = new Error('Only PDF, PNG, JPG, WEBP or TXT reports are allowed.');
    err.status = 400;
    cb(err, false);
  },
});

// ── helpers ────────────────────────────────────────────────────────────────
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
const str = (v, max = 200) => (v == null ? '' : String(v).trim().slice(0, max));
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Number(v));
const bool = (v) => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined);

const patientsOf = (doctorId) => db.filter('users', (u) => u.role === 'patient' && u.patientProfile?.assignedDoctorId === doctorId);
const reportsOf = (pid) => db.filter('reports', (r) => r.patientId === pid);
const vitalsOf = (pid) => db.filter('vitals', (v) => v.patientId === pid);
const notesOf = (pid) => db.filter('notes', (n) => n.patientId === pid);
const doctorSummary = (d) => d && { id: d.id, name: d.name, email: d.email, ...d.doctorProfile };

function patientSummary(p) {
  const risk = computeRisk(p, reportsOf(p.id), vitalsOf(p.id));
  const vit = vitalsOf(p.id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0] || null;
  const doctor = db.find('users', (u) => u.id === p.patientProfile?.assignedDoctorId);
  return {
    ...publicUser(p),
    doctor: doctorSummary(doctor),
    risk: { score: risk.score, band: risk.band, alerts: risk.alerts.length, framingham10y: risk.components.framingham.probability },
    latestVitals: vit && { heartRate: vit.heartRate, spo2: vit.spo2, systolic: vit.systolic, diastolic: vit.diastolic, recordedAt: vit.recordedAt },
    reportCount: reportsOf(p.id).length,
  };
}

function reportListItem(r) {
  const { rawText, groups, ...rest } = r;
  return { ...rest, hasFile: !!r.storedFile };
}

function patientDetail(p) {
  const reports = reportsOf(p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const vitals = vitalsOf(p.id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const doctor = db.find('users', (u) => u.id === p.patientProfile?.assignedDoctorId);
  const notes = notesOf(p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((n) => ({
    ...n, doctorName: db.find('users', (u) => u.id === n.doctorId)?.name || 'Doctor',
  }));
  return {
    patient: publicUser(p),
    doctor: doctorSummary(doctor),
    reports: reports.map(({ rawText, ...r }) => ({ ...r, rawTextPreview: (rawText || '').slice(0, 4000), hasFile: !!r.storedFile })),
    vitals: vitals.slice(-500),
    notes,
    risk: computeRisk(p, reports, vitals),
  };
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ── auth ───────────────────────────────────────────────────────────────────
app.post('/api/auth/register', wrap((req, res) => {
  const { role, name, email, password, phone } = req.body || {};
  if (!['patient', 'doctor'].includes(role)) return res.status(400).json({ error: 'Choose Patient or Doctor. Admin accounts are created by the system.' });
  if (!str(name)) return res.status(400).json({ error: 'Name is required.' });
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const lower = String(email).toLowerCase().trim();
  if (db.find('users', (u) => u.email === lower)) return res.status(409).json({ error: 'An account with this email already exists.' });

  const user = { id: newId('usr'), role, name: str(name, 80), email: lower, passwordHash: hashPassword(String(password)), phone: str(phone, 20), active: true, createdAt: now() };
  if (role === 'doctor') {
    const b = req.body;
    user.doctorProfile = { specialization: str(b.specialization, 80) || 'Cardiology', hospital: str(b.hospital, 120), licenseNo: str(b.licenseNo, 40) };
  } else {
    const b = req.body;
    const doctorId = b.doctorId && db.find('users', (u) => u.id === b.doctorId && u.role === 'doctor') ? b.doctorId : null;
    user.patientProfile = { age: num(b.age), sex: ['male', 'female'].includes(b.sex) ? b.sex : undefined, assignedDoctorId: doctorId };
  }
  db.insert('users', user);
  audit(user, 'register', `${role}:${user.id}`, `${user.name} registered as ${role}`);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

app.post('/api/auth/login', wrap((req, res) => {
  const { email, password, role } = req.body || {};
  const user = db.find('users', (u) => u.email === String(email || '').toLowerCase().trim());
  if (!user || !checkPassword(String(password || ''), user.passwordHash)) return res.status(401).json({ error: 'Incorrect email or password.' });
  if (role && user.role !== role) {
    const label = user.role[0].toUpperCase() + user.role.slice(1);
    return res.status(403).json({ error: `This account is registered as ${user.role === 'admin' ? 'an' : 'a'} ${user.role}. Please choose "${label}" in the login dropdown.` });
  }
  if (user.active === false) return res.status(403).json({ error: 'This account has been deactivated by the administrator.' });
  db.update('users', user.id, { lastLoginAt: now() });
  audit(user, 'login', `${user.role}:${user.id}`);
  res.json({ token: signToken(user), user: publicUser(user) });
}));

app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

app.put('/api/auth/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!checkPassword(String(currentPassword || ''), req.user.passwordHash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  db.update('users', req.user.id, { passwordHash: hashPassword(String(newPassword)) });
  audit(req.user, 'change-password', `${req.user.role}:${req.user.id}`);
  res.json({ ok: true });
});

// public list for the registration form & patient "choose doctor"
app.get('/api/doctors', (_req, res) => {
  res.json(db.filter('users', (u) => u.role === 'doctor' && u.active !== false).map(doctorSummary));
});

// ── patient ────────────────────────────────────────────────────────────────
app.get('/api/patient/me', requireAuth, requireRole('patient'), (req, res) => res.json(patientDetail(req.user)));

app.put('/api/patient/profile', requireAuth, requireRole('patient'), (req, res) => {
  const b = req.body || {};
  const prev = req.user.patientProfile || {};
  const profile = {
    ...prev,
    age: num(b.age) ?? prev.age,
    sex: ['male', 'female'].includes(b.sex) ? b.sex : prev.sex,
    heightCm: num(b.heightCm) ?? prev.heightCm,
    weightKg: num(b.weightKg) ?? prev.weightKg,
    smoking: ['never', 'former', 'current'].includes(b.smoking) ? b.smoking : prev.smoking,
    cigsPerDay: num(b.cigsPerDay) ?? prev.cigsPerDay,
    diabetes: bool(b.diabetes) ?? prev.diabetes,
    hypertension: bool(b.hypertension) ?? prev.hypertension,
    bpMeds: bool(b.bpMeds) ?? prev.bpMeds,
    priorStroke: bool(b.priorStroke) ?? prev.priorStroke,
    familyHistoryCAD: bool(b.familyHistoryCAD) ?? prev.familyHistoryCAD,
    chestPain: ['none', 'atypical', 'typical'].includes(b.chestPain) ? b.chestPain : prev.chestPain,
    exerciseAngina: bool(b.exerciseAngina) ?? prev.exerciseAngina,
    dyspnea: bool(b.dyspnea) ?? prev.dyspnea,
    activity: ['sedentary', 'moderate', 'active'].includes(b.activity) ? b.activity : prev.activity,
    medications: b.medications !== undefined ? str(b.medications, 500) : prev.medications,
  };
  const patch = { patientProfile: profile };
  if (b.name) patch.name = str(b.name, 80);
  if (b.phone !== undefined) patch.phone = str(b.phone, 20);
  db.update('users', req.user.id, patch);
  audit(req.user, 'update-profile', `patient:${req.user.id}`, 'Health profile updated');
  res.json(patientDetail(db.find('users', (u) => u.id === req.user.id)));
});

app.put('/api/patient/doctor', requireAuth, requireRole('patient'), (req, res) => {
  const doctor = db.find('users', (u) => u.id === req.body?.doctorId && u.role === 'doctor');
  if (!doctor) return res.status(400).json({ error: 'Doctor not found.' });
  db.update('users', req.user.id, { patientProfile: { ...req.user.patientProfile, assignedDoctorId: doctor.id } });
  audit(req.user, 'choose-doctor', `patient:${req.user.id}`, `Assigned to ${doctor.name}`);
  res.json({ doctor: doctorSummary(doctor) });
});

// ── reports ────────────────────────────────────────────────────────────────
/**
 * multipart/form-data:
 *   file      – the original report (pdf / image / txt)
 *   payload   – JSON: { rawText, fields, parameterDetails, patientName, reportDate,
 *                       facilityName, pagesProcessed, ocrEngine, patientId? }
 * The browser runs OCR (tesseract.js / pdf.js) and the cardio extractor; the
 * server classifies the report, extracts every other value and groups them.
 */
app.post('/api/reports', requireAuth, requireRole('patient', 'doctor'), upload.single('file'), wrap((req, res) => {
  let payload = {};
  try { payload = JSON.parse(req.body?.payload || '{}'); } catch { return res.status(400).json({ error: 'Invalid report data.' }); }
  const patientId = req.user.role === 'patient' ? req.user.id : payload.patientId;
  if (!canAccessPatient(req.user, patientId)) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).json({ error: 'You can only upload reports for your own patients.' });
  }
  const rawText = String(payload.rawText || '').slice(0, 200000);
  if (!rawText.trim() && !req.file) return res.status(400).json({ error: 'No report text or file received.' });

  const fields = payload.fields && typeof payload.fields === 'object' ? payload.fields : {};
  const classification = classifyReport(rawText, fields);
  const grouped = buildGroupedData({ rawText, fields, patientName: payload.patientName, reportDate: payload.reportDate, facilityName: payload.facilityName });

  const report = {
    id: newId('rep'),
    patientId,
    uploadedBy: req.user.id,
    uploadedByRole: req.user.role,
    fileName: str(req.file?.originalname || payload.fileName || 'report.txt', 160),
    storedFile: req.file ? path.basename(req.file.path) : null,
    mimeType: req.file?.mimetype || 'text/plain',
    size: req.file?.size || rawText.length,
    reportDate: str(payload.reportDate, 40) || now().slice(0, 10),
    facilityName: str(payload.facilityName, 120),
    rawText,
    fields,
    parameterDetails: Array.isArray(payload.parameterDetails) ? payload.parameterDetails.slice(0, 200) : [],
    classification,
    groups: grouped.groups,
    parameterCount: grouped.parameterCount,
    abnormalCount: grouped.abnormalCount,
    pagesProcessed: num(payload.pagesProcessed),
    ocrEngine: str(payload.ocrEngine, 60) || 'tesseract.js',
    createdAt: now(),
  };
  db.insert('reports', report);
  audit(req.user, 'upload-report', `patient:${patientId}`, `${report.fileName} → ${classification.label} (${grouped.parameterCount} values)`);
  res.status(201).json({ report, risk: computeRisk(db.find('users', (u) => u.id === patientId), reportsOf(patientId), vitalsOf(patientId)) });
}));

app.get('/api/reports/:id', requireAuth, (req, res) => {
  const r = db.find('reports', (x) => x.id === req.params.id);
  if (!r || !canAccessPatient(req.user, r.patientId)) return res.status(404).json({ error: 'Report not found.' });
  res.json(r);
});

app.get('/api/reports/:id/file', requireAuth, (req, res) => {
  const r = db.find('reports', (x) => x.id === req.params.id);
  if (!r || !canAccessPatient(req.user, r.patientId) || !r.storedFile) return res.status(404).json({ error: 'File not found.' });
  const file = path.join(UPLOAD_DIR, path.basename(r.storedFile));
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'File missing on server.' });
  res.setHeader('Content-Type', r.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${r.fileName.replace(/"/g, '')}"`);
  fs.createReadStream(file).pipe(res);
});

app.delete('/api/reports/:id', requireAuth, (req, res) => {
  const r = db.find('reports', (x) => x.id === req.params.id);
  if (!r || !canAccessPatient(req.user, r.patientId)) return res.status(404).json({ error: 'Report not found.' });
  if (req.user.role === 'doctor' && r.uploadedBy !== req.user.id) return res.status(403).json({ error: 'Doctors can only delete reports they uploaded.' });
  db.remove('reports', (x) => x.id === r.id);
  if (r.storedFile) fs.unlink(path.join(UPLOAD_DIR, path.basename(r.storedFile)), () => {});
  audit(req.user, 'delete-report', `patient:${r.patientId}`, r.fileName);
  res.json({ ok: true });
});

// ── vitals (real-time) ─────────────────────────────────────────────────────
const VITAL_LIMITS = { heartRate: [20, 250], pulse: [20, 250], spo2: [50, 100], systolic: [60, 260], diastolic: [30, 160], hrv: [0, 300], stSegment: [-1, 1], qtc: [250, 700], respRate: [4, 60], temperature: [90, 110] };

function cleanVital(v, patientId, user) {
  const out = { id: newId('vit'), patientId, source: ['simulator', 'ble', 'manual', 'camera'].includes(v.source) ? v.source : 'manual', recordedAt: v.recordedAt && !Number.isNaN(Date.parse(v.recordedAt)) ? new Date(v.recordedAt).toISOString() : now(), enteredBy: user.id };
  for (const [k, [lo, hi]] of Object.entries(VITAL_LIMITS)) {
    const n = num(v[k]);
    if (n !== undefined && n >= lo && n <= hi) out[k] = Number(n.toFixed(k === 'stSegment' ? 3 : 1));
  }
  if (Array.isArray(v.ecgStrip)) out.ecgStrip = v.ecgStrip.slice(0, 1500).map((x) => Number(Number(x).toFixed(3))).filter(Number.isFinite);
  if (v.ecgSampleRate) out.ecgSampleRate = num(v.ecgSampleRate);
  return out;
}

app.post('/api/vitals', requireAuth, requireRole('patient', 'doctor'), (req, res) => {
  const patientId = req.user.role === 'patient' ? req.user.id : req.body?.patientId;
  if (!canAccessPatient(req.user, patientId)) return res.status(403).json({ error: 'Not your patient.' });
  const items = Array.isArray(req.body?.readings) ? req.body.readings.slice(0, 120) : [req.body];
  const clean = items.map((v) => cleanVital(v || {}, patientId, req.user)).filter((v) => v.heartRate || v.systolic || v.spo2);
  if (!clean.length) return res.status(400).json({ error: 'No valid readings.' });
  db.insertMany('vitals', clean);
  // keep at most 2000 readings per patient
  const all = vitalsOf(patientId);
  if (all.length > 2000) {
    const drop = new Set(all.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)).slice(0, all.length - 2000).map((v) => v.id));
    db.remove('vitals', (v) => drop.has(v.id));
  }
  if (clean.some((v) => v.source === 'manual')) audit(req.user, 'enter-vitals', `patient:${patientId}`, `${clean.length} manual reading(s)`);
  res.status(201).json({ saved: clean.length });
});

app.get('/api/patients/:id/vitals', requireAuth, (req, res) => {
  if (!canAccessPatient(req.user, req.params.id)) return res.status(404).json({ error: 'Patient not found.' });
  const since = req.query.since ? String(req.query.since) : '';
  res.json(vitalsOf(req.params.id).filter((v) => !since || v.recordedAt > since).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)).slice(-500));
});

// ── doctor ─────────────────────────────────────────────────────────────────
app.get('/api/doctor/patients', requireAuth, requireRole('doctor'), (req, res) => {
  res.json(patientsOf(req.user.id).map(patientSummary).sort((a, b) => b.risk.score - a.risk.score));
});

app.put('/api/doctor/profile', requireAuth, requireRole('doctor'), (req, res) => {
  const b = req.body || {};
  const prev = req.user.doctorProfile || {};
  db.update('users', req.user.id, {
    name: str(b.name, 80) || req.user.name,
    phone: b.phone !== undefined ? str(b.phone, 20) : req.user.phone,
    doctorProfile: { specialization: str(b.specialization, 80) || prev.specialization, hospital: str(b.hospital, 120) || prev.hospital, licenseNo: str(b.licenseNo, 40) || prev.licenseNo },
  });
  audit(req.user, 'update-profile', `doctor:${req.user.id}`, 'Doctor profile updated');
  res.json({ user: publicUser(db.find('users', (u) => u.id === req.user.id)) });
});

app.get('/api/patients/:id', requireAuth, (req, res) => {
  const p = db.find('users', (u) => u.id === req.params.id && u.role === 'patient');
  if (!p || !canAccessPatient(req.user, p.id)) return res.status(404).json({ error: 'Patient not found or not assigned to you.' });
  if (req.user.role !== 'patient') audit(req.user, 'view-patient', `patient:${p.id}`, p.name);
  res.json(patientDetail(p));
});

app.post('/api/patients/:id/notes', requireAuth, requireRole('doctor'), (req, res) => {
  if (!canAccessPatient(req.user, req.params.id)) return res.status(404).json({ error: 'Patient not found.' });
  const text = str(req.body?.text, 4000);
  if (!text) return res.status(400).json({ error: 'Write a note first.' });
  const note = { id: newId('note'), patientId: req.params.id, doctorId: req.user.id, text, category: str(req.body?.category, 40) || 'Clinical note', createdAt: now() };
  db.insert('notes', note);
  audit(req.user, 'add-note', `patient:${req.params.id}`, text.slice(0, 80));
  res.status(201).json({ ...note, doctorName: req.user.name });
});

// ── ML model info & what-if prediction ─────────────────────────────────────
app.get('/api/ml/models', requireAuth, (_req, res) => {
  const strip = ({ mean, scale, ...m }) => m;
  res.json({ framingham: strip(MODELS.framingham), uci: strip(MODELS.uci) });
});

app.post('/api/ml/predict', requireAuth, requireRole('doctor', 'admin'), (req, res) => {
  const model = MODELS[req.body?.model === 'uci' ? 'uci' : 'framingham'];
  const r = predictLogReg(model, req.body?.input || {});
  res.json({ probability: Number((r.probability * 100).toFixed(1)), imputed: r.imputed, contributions: r.contributions });
});

app.get('/api/ml/dataset/:name', requireAuth, requireRole('doctor', 'admin'), (req, res) => {
  const files = { framingham: 'framingham.csv', uci: 'uci_heart.csv' };
  const f = files[req.params.name];
  if (!f) return res.status(404).json({ error: 'Unknown dataset.' });
  const csv = fs.readFileSync(path.join(__dirname, '..', 'ml', 'datasets', f), 'utf8').replace(/^﻿/, '');
  const lines = csv.split(/\r\n|\r|\n/).filter(Boolean);
  const header = lines[0].split(',');
  const offset = Math.max(0, num(req.query.offset) || 0);
  const limit = Math.min(200, num(req.query.limit) || 50);
  const rows = lines.slice(1 + offset, 1 + offset + limit).map((l) => l.split(','));
  res.json({ name: f, header, total: lines.length - 1, offset, rows });
});

// ── admin ──────────────────────────────────────────────────────────────────
app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const users = db.all('users');
  const doctors = users.filter((u) => u.role === 'doctor');
  const patients = users.filter((u) => u.role === 'patient');
  const summaries = patients.map(patientSummary);
  const reports = db.all('reports');
  const byType = {};
  for (const r of reports) {
    const k = r.classification?.label || 'Other';
    byType[k] = (byType[k] || 0) + 1;
  }
  const bands = { Low: 0, Moderate: 0, High: 0, 'Very High': 0 };
  summaries.forEach((s) => (bands[s.risk.band] = (bands[s.risk.band] || 0) + 1));
  res.json({
    counts: {
      doctors: doctors.length,
      patients: patients.length,
      admins: users.filter((u) => u.role === 'admin').length,
      reports: reports.length,
      vitals: db.all('vitals').length,
      notes: db.all('notes').length,
      unassignedPatients: patients.filter((p) => !p.patientProfile?.assignedDoctorId).length,
      highRiskPatients: summaries.filter((s) => s.risk.score >= 55).length,
    },
    riskBands: bands,
    reportsByType: byType,
    doctors: doctors.map((d) => ({ ...publicUser(d), patientCount: patientsOf(d.id).length, notesWritten: db.filter('notes', (n) => n.doctorId === d.id).length })),
    patients: summaries,
  });
});

app.get('/api/admin/activity', requireAuth, requireRole('admin'), (req, res) => {
  const role = String(req.query.role || '');
  const list = db.all('audit').filter((a) => !role || a.actorRole === role).slice(-1000).reverse();
  res.json(list);
});

app.get('/api/admin/reports', requireAuth, requireRole('admin'), (_req, res) => {
  const name = (id) => db.find('users', (u) => u.id === id)?.name || '—';
  res.json(db.all('reports').map((r) => ({ ...reportListItem(r), patientName: name(r.patientId), uploadedByName: name(r.uploadedBy) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.get('/api/admin/notes', requireAuth, requireRole('admin'), (_req, res) => {
  const name = (id) => db.find('users', (u) => u.id === id)?.name || '—';
  res.json(db.all('notes').map((n) => ({ ...n, patientName: name(n.patientId), doctorName: name(n.doctorId) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.put('/api/admin/patients/:id/assign', requireAuth, requireRole('admin'), (req, res) => {
  const p = db.find('users', (u) => u.id === req.params.id && u.role === 'patient');
  if (!p) return res.status(404).json({ error: 'Patient not found.' });
  const doctorId = req.body?.doctorId || null;
  if (doctorId && !db.find('users', (u) => u.id === doctorId && u.role === 'doctor')) return res.status(400).json({ error: 'Doctor not found.' });
  db.update('users', p.id, { patientProfile: { ...p.patientProfile, assignedDoctorId: doctorId } });
  audit(req.user, 'assign-doctor', `patient:${p.id}`, doctorId ? `→ ${db.find('users', (u) => u.id === doctorId).name}` : 'unassigned');
  res.json(patientSummary(db.find('users', (u) => u.id === p.id)));
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const u = db.find('users', (x) => x.id === req.params.id);
  if (!u || u.role === 'admin') return res.status(404).json({ error: 'User not found.' });
  const active = bool(req.body?.active);
  if (active === undefined) return res.status(400).json({ error: 'Send { active: true|false }.' });
  db.update('users', u.id, { active });
  audit(req.user, active ? 'activate-user' : 'deactivate-user', `${u.role}:${u.id}`, u.name);
  res.json(publicUser(db.find('users', (x) => x.id === u.id)));
});

app.delete('/api/admin/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const u = db.find('users', (x) => x.id === req.params.id);
  if (!u || u.role === 'admin') return res.status(404).json({ error: 'User not found.' });
  if (u.role === 'patient') {
    for (const r of reportsOf(u.id)) if (r.storedFile) fs.unlink(path.join(UPLOAD_DIR, path.basename(r.storedFile)), () => {});
    db.remove('reports', (r) => r.patientId === u.id);
    db.remove('vitals', (v) => v.patientId === u.id);
    db.remove('notes', (n) => n.patientId === u.id);
  } else {
    for (const p of patientsOf(u.id)) db.update('users', p.id, { patientProfile: { ...p.patientProfile, assignedDoctorId: null } });
  }
  db.remove('users', (x) => x.id === u.id);
  audit(req.user, 'delete-user', `${u.role}:${u.id}`, u.name);
  res.json({ ok: true });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, time: now(), users: db.all('users').length, aiConfigured: !!process.env.GROQ_API_KEY }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route.' }));

// ── production: serve the built front end ──────────────────────────────────
const DIST = path.join(__dirname, '..', 'dist');
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

// errors (multer messages etc.)
app.use((err, _req, res, _next) => {
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : err instanceof multer.MulterError ? 400 : err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 15 MB.' : status >= 500 ? 'Server error — please try again.' : err.message || 'Something went wrong.' });
});

app.listen(PORT, () => console.log(`[api] CardioCare API running on http://localhost:${PORT}`));
