/**
 * API client for the CardioCare portal (talks to server/index.js).
 * The JWT is kept in localStorage so a refresh keeps the user signed in.
 */

export type Role = 'patient' | 'doctor' | 'admin';

export interface PatientProfile {
  age?: number;
  sex?: 'male' | 'female';
  heightCm?: number;
  weightKg?: number;
  smoking?: 'never' | 'former' | 'current';
  cigsPerDay?: number;
  diabetes?: boolean;
  hypertension?: boolean;
  bpMeds?: boolean;
  priorStroke?: boolean;
  familyHistoryCAD?: boolean;
  chestPain?: 'none' | 'atypical' | 'typical';
  exerciseAngina?: boolean;
  dyspnea?: boolean;
  activity?: 'sedentary' | 'moderate' | 'active';
  medications?: string;
  assignedDoctorId?: string | null;
  datasetSource?: string;
}

export interface DoctorProfile {
  specialization?: string;
  hospital?: string;
  licenseNo?: string;
}

export interface User {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone?: string;
  active?: boolean;
  createdAt: string;
  lastLoginAt?: string;
  patientProfile?: PatientProfile;
  doctorProfile?: DoctorProfile;
}

export interface DoctorSummary extends DoctorProfile {
  id: string;
  name: string;
  email: string;
}

export interface ReportItem {
  name: string;
  key?: string;
  value: string | number | string[];
  numeric?: number | null;
  unit?: string;
  group: string;
  flag: 'normal' | 'high' | 'low' | 'borderline';
  referenceRange?: string;
  source?: string;
  verified?: boolean;
}

export interface Classification {
  type: string;
  label: string;
  category: string;
  isBloodReport: boolean;
  confidence: number;
  panels: string[];
  secondaryTypes: { type: string; label: string }[];
  matchedKeywords: string[];
}

export interface Report {
  id: string;
  patientId: string;
  uploadedBy: string;
  uploadedByRole: string;
  fileName: string;
  mimeType: string;
  size: number;
  reportDate: string;
  facilityName?: string;
  classification: Classification;
  groups: { group: string; items: ReportItem[] }[];
  parameterCount: number;
  abnormalCount: number;
  rawTextPreview?: string;
  ocrEngine?: string;
  pagesProcessed?: number;
  hasFile: boolean;
  createdAt: string;
}

export interface Vital {
  id: string;
  patientId: string;
  source: string;
  heartRate?: number;
  pulse?: number;
  spo2?: number;
  systolic?: number;
  diastolic?: number;
  hrv?: number;
  stSegment?: number;
  qtc?: number;
  respRate?: number;
  temperature?: number;
  ecgStrip?: number[];
  ecgSampleRate?: number;
  recordedAt: string;
}

export interface Note {
  id: string;
  patientId: string;
  doctorId: string;
  doctorName: string;
  text: string;
  category: string;
  createdAt: string;
}

export interface Contribution {
  feature: string;
  value: number;
  effect: number;
  imputed: boolean;
}

export interface RiskResult {
  score: number;
  band: 'Low' | 'Moderate' | 'High' | 'Very High';
  computedAt: string;
  components: {
    framingham: { label: string; probability: number; index: number; weight: number; imputed: string[]; contributions: Contribution[]; auc: number };
    uci: { label: string; probability: number; index: number; weight: number; imputed: string[]; contributions: Contribution[]; auc: number };
    biomarker: { label: string; index: number; weight: number; factors: { points: number; label: string; value: unknown }[] };
  };
  inputs: Record<string, unknown> & { sources: Record<string, string> };
  alerts: string[];
  missing: string[];
}

export interface PatientDetail {
  patient: User;
  doctor: DoctorSummary | null;
  reports: Report[];
  vitals: Vital[];
  notes: Note[];
  risk: RiskResult;
}

export interface PatientSummary extends User {
  doctor: DoctorSummary | null;
  risk: { score: number; band: RiskResult['band']; alerts: number; framingham10y: number };
  latestVitals: { heartRate?: number; spo2?: number; systolic?: number; diastolic?: number; recordedAt: string } | null;
  reportCount: number;
}

const TOKEN_KEY = 'cardiocare_token';

export const tokenStore = {
  get: () => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch { /* storage unavailable */ }
  },
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: opts.method || (body ? 'POST' : 'GET'), headers, body });
  } catch {
    throw new ApiError('Cannot reach the server. Is the API running? (npm run dev starts both)', 0);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

/** Opens an uploaded report file (needs the auth header, so we fetch a blob). */
export async function openReportFile(reportId: string) {
  const token = tokenStore.get();
  const res = await fetch(`/api/reports/${reportId}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError('Original file is not available.', res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
