/**
 * Tiny JSON-file database
 * =======================
 * Pure JavaScript (no native modules), so the project runs on Windows, macOS
 * and Linux with a plain `npm install`. Every write goes to a temp file first
 * and is then renamed over the real file, so a crash never leaves half a file.
 *
 * Collections:
 *   users    – patients, doctors and admins (role field)
 *   reports  – uploaded medical reports + OCR text + grouped extracted values
 *   vitals   – real-time readings (heart rate, pulse, SpO2, BP, ECG strip …)
 *   notes    – doctor remarks on a patient
 *   audit    – every create / update made by any user (shown to the admin)
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load ../.env (PORT, JWT_SECRET, ADMIN_EMAIL …) without extra packages.
const ENV_FILE = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && process.env[m[1]] === undefined && m[2] !== '') process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = { users: [], reports: [], vitals: [], notes: [], audit: [] };

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

let state = load();

function load() {
  if (!fs.existsSync(DB_FILE)) return structuredClone(EMPTY);
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { ...structuredClone(EMPTY), ...parsed };
  } catch (err) {
    const backup = DB_FILE + '.corrupt-' + Date.now();
    fs.copyFileSync(DB_FILE, backup);
    console.error(`[db] db.json could not be parsed; moved to ${backup} and started empty.`, err);
    return structuredClone(EMPTY);
  }
}

function persist() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
export const now = () => new Date().toISOString();

export const db = {
  all(collection) {
    return state[collection];
  },
  find(collection, predicate) {
    return state[collection].find(predicate);
  },
  filter(collection, predicate) {
    return state[collection].filter(predicate);
  },
  insert(collection, doc) {
    state[collection].push(doc);
    persist();
    return doc;
  },
  insertMany(collection, docs) {
    state[collection].push(...docs);
    persist();
    return docs;
  },
  update(collection, id, patch) {
    const doc = state[collection].find((d) => d.id === id);
    if (!doc) return null;
    Object.assign(doc, patch, { updatedAt: now() });
    persist();
    return doc;
  },
  remove(collection, predicate) {
    const before = state[collection].length;
    state[collection] = state[collection].filter((d) => !predicate(d));
    if (state[collection].length !== before) persist();
    return before - state[collection].length;
  },
  isEmpty() {
    return state.users.length === 0;
  },
};

/** Records who entered or changed what — the admin "all data entered" view. */
export function audit(actor, action, target, detail = '') {
  const entry = {
    id: newId('aud'),
    actorId: actor?.id ?? null,
    actorName: actor?.name ?? 'system',
    actorRole: actor?.role ?? 'system',
    action,
    target,
    detail,
    at: now(),
  };
  state.audit.push(entry);
  // keep the log bounded
  if (state.audit.length > 5000) state.audit = state.audit.slice(-5000);
  persist();
  return entry;
}
