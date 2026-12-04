/**
 * Authentication helpers — bcrypt password hashing + JWT sessions.
 * Three roles: patient, doctor, admin.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db, DATA_DIR } from './db.js';

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.jwt_secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const SECRET = loadSecret();
const TOKEN_TTL = '12h';

export const ROLES = ['patient', 'doctor', 'admin'];

export const hashPassword = (pw) => bcrypt.hashSync(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compareSync(pw, hash);

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: TOKEN_TTL });
}

/** Strips secrets before a user object leaves the server. */
export function publicUser(u) {
  if (!u) return null;
  const { passwordHash, ...rest } = u;
  return rest;
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  try {
    const payload = jwt.verify(token, SECRET);
    const user = db.find('users', (u) => u.id === payload.sub);
    if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
    if (user.active === false) return res.status(403).json({ error: 'This account has been deactivated by the administrator.' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this page.' });
    }
    next();
  };
}

/**
 * Can `user` read the record of patient `patientId`?
 *  - the patient themself
 *  - the doctor the patient is assigned to
 *  - any admin
 */
export function canAccessPatient(user, patientId) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'patient') return user.id === patientId;
  if (user.role === 'doctor') {
    const p = db.find('users', (u) => u.id === patientId && u.role === 'patient');
    return !!p && p.patientProfile?.assignedDoctorId === user.id;
  }
  return false;
}
