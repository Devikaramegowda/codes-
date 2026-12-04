/**
 * Backend end-to-end test — `npm run test:api`
 * Starts the API on a spare port with an empty temporary database, then checks
 * every endpoint: auth & roles, access control, report upload/classification,
 * vitals, notes, risk scoring, admin tools, ML endpoints and the AI gateway.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cardiocare-test-'));
const PORT = 5600 + Math.floor(Math.random() * 300);
const BASE = `http://localhost:${PORT}/api`;

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

async function call(p, { method, body, token, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + p, { method: method || (payload ? 'POST' : 'GET'), headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR, JWT_SECRET: 'test-secret', GROQ_API_KEY: '', ADMIN_EMAIL: 'admin@cardiocare.in', ADMIN_PASSWORD: 'Admin@123' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`${BASE}/health`); if (r.ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('API did not start:\n' + log);
}

try {
  await waitUp();

  console.log('\nHealth & seed');
  let r = await call('/health');
  check('health endpoint', r.status === 200 && r.data.ok);
  check('demo data seeded (1 admin + 2 doctors + 8 patients)', r.data.users === 11, JSON.stringify(r.data));
  check('unknown API route → 404 JSON', (await call('/does-not-exist')).status === 404);

  console.log('\nAuthentication & roles');
  r = await call('/auth/login', { body: { email: 'admin@cardiocare.in', password: 'wrong', role: 'admin' } });
  check('wrong password rejected (401)', r.status === 401);
  r = await call('/auth/login', { body: { email: 'admin@cardiocare.in', password: 'Admin@123', role: 'doctor' } });
  check('wrong role in dropdown rejected (403)', r.status === 403 && /admin/i.test(r.data.error));
  r = await call('/auth/login', { body: { email: 'admin@cardiocare.in', password: 'Admin@123', role: 'admin' } });
  const admin = r.data.token;
  check('admin login', r.status === 200 && !!admin && r.data.user.role === 'admin');
  check('password hash never returned', !('passwordHash' in r.data.user));
  r = await call('/auth/register', { body: { role: 'admin', name: 'X', email: 'x@x.com', password: 'secret1' } });
  check('cannot self-register as admin', r.status === 400);
  r = await call('/auth/register', { body: { role: 'patient', name: 'X', email: 'bad', password: 'secret1' } });
  check('invalid email rejected', r.status === 400);
  r = await call('/auth/register', { body: { role: 'patient', name: 'X', email: 'x@x.com', password: '123' } });
  check('short password rejected', r.status === 400);

  r = await call('/auth/register', { body: { role: 'doctor', name: 'Dr. Test', email: 'doc@test.com', password: 'secret1', specialization: 'Cardiology' } });
  const doc = r.data.token; const docId = r.data.user?.id;
  check('doctor registration', r.status === 201 && r.data.user.doctorProfile.specialization === 'Cardiology');
  r = await call('/doctors');
  check('public doctor list includes new doctor', r.data.some((d) => d.id === docId));
  r = await call('/auth/register', { body: { role: 'patient', name: 'Pat Test', email: 'pat@test.com', password: 'secret1', age: 58, sex: 'male', doctorId: docId } });
  const pat = r.data.token; const patId = r.data.user?.id;
  check('patient registration with doctor', r.status === 201 && r.data.user.patientProfile.assignedDoctorId === docId);
  check('duplicate email rejected (409)', (await call('/auth/register', { body: { role: 'patient', name: 'P', email: 'pat@test.com', password: 'secret1' } })).status === 409);
  check('/auth/me returns user', (await call('/auth/me', { token: pat })).data.user.id === patId);
  check('no token → 401', (await call('/patient/me')).status === 401);
  check('bad token → 401', (await call('/patient/me', { token: 'abc' })).status === 401);

  console.log('\nPatient profile & risk');
  r = await call('/patient/me', { token: pat });
  const risk0 = r.data.risk.score;
  check('patient record loads with a risk score', r.status === 200 && typeof risk0 === 'number');
  r = await call('/patient/profile', { method: 'PUT', token: pat, body: { heightCm: 170, weightKg: 92, smoking: 'current', cigsPerDay: 20, diabetes: true, hypertension: true, chestPain: 'typical' } });
  check('profile update saved', r.status === 200 && r.data.patient.patientProfile.smoking === 'current');
  check('risk score rises with risk factors', r.data.risk.score > risk0, `${risk0} → ${r.data.risk.score}`);
  check('patient cannot open admin API (403)', (await call('/admin/overview', { token: pat })).status === 403);
  check('patient cannot open doctor list API (403)', (await call('/doctor/patients', { token: pat })).status === 403);

  console.log('\nReport upload, OCR text classification & grouping');
  const fixture = fs.readFileSync(path.join(ROOT, 'public', 'fixtures', 'High_Risk_CAD_Clinical_Report.txt'), 'utf8');
  let form = new FormData();
  form.append('file', new Blob([fixture], { type: 'text/plain' }), 'cardio_report.txt');
  form.append('payload', JSON.stringify({ rawText: fixture, fields: { cac: 620, stenosisSeverity: 'severe' }, reportDate: '2026-10-10' }));
  r = await call('/reports', { token: pat, form });
  const rep = r.data.report;
  check('report uploaded (201)', r.status === 201);
  check('detected as blood + cardiac report', rep?.classification.isBloodReport && /Comprehensive/i.test(rep.classification.label), rep?.classification.label);
  const groups = rep?.groups.map((g) => g.group) || [];
  check('values grouped (lipid, sugar, cardiac markers, CT)', ['Lipid Profile', 'Blood Sugar / Glycemic Control', 'Cardiac & Inflammatory Markers', 'Coronary Imaging (CT / CAC)'].every((g) => groups.includes(g)), groups.join(', '));
  const ldl = rep?.groups.flatMap((g) => g.items).find((i) => i.name === 'LDL Cholesterol');
  check('LDL 188 extracted and flagged high', ldl?.numeric === 188 && ldl.flag === 'high');
  check('risk alerts raised from report', r.data.risk.alerts.length >= 1 && r.data.risk.score >= 75, `score ${r.data.risk.score}`);

  const ecgText = fs.readFileSync(path.join(ROOT, 'public', 'sample_reports', 'ECG_Report_Sample.txt'), 'utf8');
  form = new FormData();
  form.append('payload', JSON.stringify({ rawText: ecgText, fields: {} }));
  r = await call('/reports', { token: pat, form });
  check('ECG report classified as ECG', r.data.report?.classification.type === 'ecg');
  check('QTc extracted from "QT/QTc" line', r.data.report?.groups.flatMap((g) => g.items).some((i) => i.name === 'QTc Interval' && i.numeric === 462));

  form = new FormData();
  form.append('file', new Blob(['MZ'], { type: 'application/octet-stream' }), 'virus.exe');
  form.append('payload', '{}');
  check('disallowed file type rejected (400)', (await call('/reports', { token: pat, form })).status === 400);

  r = await call(`/reports/${rep.id}`, { token: pat });
  check('report detail readable by owner', r.status === 200 && r.data.rawText.includes('LDL'));
  const fileRes = await fetch(`${BASE}/reports/${rep.id}/file`, { headers: { Authorization: `Bearer ${pat}` } });
  check('original file downloadable', fileRes.ok && (await fileRes.text()).includes('METROPOLITAN'));

  console.log('\nReal-time vitals');
  r = await call('/vitals', { token: pat, body: { readings: [
    { source: 'simulator', heartRate: 88, pulse: 89, spo2: 97, systolic: 150, diastolic: 95, stSegment: -0.12, qtc: 460, ecgStrip: Array.from({ length: 750 }, (_, i) => Math.sin(i / 10)) },
    { source: 'ble', heartRate: 999 },
  ] } });
  check('valid reading saved, impossible reading dropped', r.status === 201 && r.data.saved === 1, JSON.stringify(r.data));
  r = await call(`/patients/${patId}/vitals`, { token: doc });
  check('assigned doctor sees live vitals with ECG strip', r.status === 200 && r.data.some((v) => v.ecgStrip?.length === 750));

  console.log('\nDoctor access control & notes');
  r = await call('/doctor/patients', { token: doc });
  check('doctor list contains assigned patient', r.data.some((p) => p.id === patId));
  r = await call(`/patients/${patId}`, { token: doc });
  check('doctor opens full patient record', r.status === 200 && r.data.reports.length === 2 && r.data.vitals.length >= 1);
  const other = (await call('/auth/login', { body: { email: 'vikram.shetty@cardiocare.in', password: 'Doctor@123', role: 'doctor' } })).data.token;
  check('another doctor cannot open this patient (404)', (await call(`/patients/${patId}`, { token: other })).status === 404);
  check('another doctor cannot upload for this patient (403)', (await (async () => { const f = new FormData(); f.append('payload', JSON.stringify({ patientId: patId, rawText: 'x' })); return call('/reports', { token: other, form: f }); })()).status === 403);
  r = await call(`/patients/${patId}/notes`, { token: doc, body: { text: 'Start statin. Repeat lipids in 6 weeks.', category: 'Prescription' } });
  check('doctor adds note', r.status === 201);
  check('patient cannot add notes (403)', (await call(`/patients/${patId}/notes`, { token: pat, body: { text: 'hi' } })).status === 403);
  check('patient sees the doctor note', (await call('/patient/me', { token: pat })).data.notes.length === 1);

  console.log('\nML models & datasets');
  r = await call('/ml/models', { token: doc });
  check('model info (Framingham + UCI) with metrics', r.data.framingham?.metrics.auc > 0.6 && r.data.uci?.metrics.auc > 0.6);
  r = await call('/ml/predict', { token: doc, body: { model: 'framingham', input: { male: 1, age: 65, sysBP: 170, totChol: 280, currentSmoker: 1, cigsPerDay: 20 } } });
  const high = r.data.probability;
  r = await call('/ml/predict', { token: doc, body: { model: 'framingham', input: { male: 0, age: 35, sysBP: 110, totChol: 170, currentSmoker: 0, cigsPerDay: 0 } } });
  check('what-if prediction: high-risk input > low-risk input', high > r.data.probability, `${high} vs ${r.data.probability}`);
  r = await call('/ml/dataset/framingham?offset=0&limit=5', { token: doc });
  check('Kaggle dataset rows served (4,240 rows)', r.data.total === 4240 && r.data.rows.length === 5);
  check('patients cannot browse datasets (403)', (await call('/ml/dataset/uci', { token: pat })).status === 403);

  console.log('\nAI explanations (existing Groq gateway)');
  const g = await fetch(`${BASE}/groq/explain`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'score_meaning', scoreData: { riskScore: 60, riskBand: 'Moderate', topContributors: ['BP'] } }) });
  const gj = await g.json();
  check('gateway answers (no key → safe "not configured" response, UI uses fallback text)', gj && gj.success === false && gj.error === 'CREDENTIALS_NOT_CONFIGURED', JSON.stringify(gj));
  check('gateway validates input', (await (await fetch(`${BASE}/groq/explain`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"type":"x"}' })).json()).error === 'INVALID_TYPE');

  console.log('\nAdmin');
  r = await call('/admin/overview', { token: admin });
  check('counts: 3 doctors, 9 patients', r.data.counts.doctors === 3 && r.data.counts.patients === 9, JSON.stringify(r.data.counts));
  check('report counted', r.data.counts.reports === 10);
  r = await call('/admin/activity', { token: admin });
  const actions = new Set(r.data.map((a) => a.action));
  check('activity log records patient & doctor entries', ['register', 'update-profile', 'upload-report', 'add-note'].every((a) => actions.has(a)), [...actions].join(','));
  check('activity filter by role', (await call('/admin/activity?role=doctor', { token: admin })).data.every((a) => a.actorRole === 'doctor'));
  check('admin sees all reports', (await call('/admin/reports', { token: admin })).data.length === 10);
  check('admin sees all notes', (await call('/admin/notes', { token: admin })).data.length === 1);
  r = await call(`/admin/patients/${patId}/assign`, { method: 'PUT', token: admin, body: { doctorId: null } });
  check('admin unassigns doctor', r.status === 200 && !r.data.doctor);
  check('unassigned doctor loses access', (await call(`/patients/${patId}`, { token: doc })).status === 404);
  await call(`/admin/patients/${patId}/assign`, { method: 'PUT', token: admin, body: { doctorId: docId } });
  await call(`/admin/users/${patId}`, { method: 'PATCH', token: admin, body: { active: false } });
  check('deactivated patient cannot sign in', (await call('/auth/login', { body: { email: 'pat@test.com', password: 'secret1', role: 'patient' } })).status === 403);
  check('deactivated patient token blocked', (await call('/patient/me', { token: pat })).status === 403);
  await call(`/admin/users/${patId}`, { method: 'PATCH', token: admin, body: { active: true } });
  check('reactivated patient can sign in', (await call('/auth/login', { body: { email: 'pat@test.com', password: 'secret1', role: 'patient' } })).status === 200);
  check('doctor cannot use admin API (403)', (await call('/admin/overview', { token: doc })).status === 403);

  console.log('\nPassword & deletion');
  r = await call('/auth/password', { method: 'PUT', token: pat, body: { currentPassword: 'secret1', newPassword: 'secret2' } });
  check('patient changes password', r.status === 200 && (await call('/auth/login', { body: { email: 'pat@test.com', password: 'secret2', role: 'patient' } })).status === 200);
  check('patient deletes own report', (await call(`/reports/${rep.id}`, { method: 'DELETE', token: pat })).status === 200);
  r = await call(`/admin/users/${patId}`, { method: 'DELETE', token: admin });
  const after = (await call('/admin/overview', { token: admin })).data.counts;
  check('deleting patient removes their reports, vitals and notes', r.status === 200 && after.patients === 8 && after.notes === 0 && after.reports === 8, JSON.stringify(after));
  check('database file written', fs.existsSync(path.join(DATA_DIR, 'db.json')));
} catch (err) {
  failed++;
  console.error('\nTest run crashed:', err, '\n--- server log ---\n', log);
} finally {
  server.kill();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
