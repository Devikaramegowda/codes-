/**
 * DashboardHome — Default Landing View
 * ======================================
 * Top row: 4 stat cards (Risk Score, Heart Rate, Blood Pressure, HRV RMSSD)
 * Below: INTERHEART Weights panel
 *
 * UI PASS ONLY — no logic, reads from store.
 */

import React, { useState } from 'react';
import { useSimStore } from '../../store/simStore';
<<<<<<< HEAD
=======
import { WEIGHTS } from '../../riskEngine';
>>>>>>> origin/main
import { classifyBP } from '../../lib/bpRanges';
import { CardiacReadouts } from '../layout/RightPanelContent';
import { CVDInfoPanel } from './CVDInfoPanel';
import { RangeIndicator } from '../RangeIndicator';
import { FaiCard, CacCard } from './CtBiomarkerCards';
<<<<<<< HEAD
import { CadRiskTrendBar } from './CadRiskTrendBar';
=======
>>>>>>> origin/main

// ── Risk helpers ─────────────────────────────────────────────────────────────

function getRiskColor(band: string): string {
  if (band === 'High') return 'var(--risk-high)';
  if (band === 'Moderate') return 'var(--risk-moderate)';
  return 'var(--risk-low)';
}

function hrvStatusLabel(hrv: number): { label: string; color: string } {
  if (hrv < 20) return { label: 'Low', color: 'var(--risk-moderate)' };
  return { label: 'Healthy', color: 'var(--risk-low)' };
}

<<<<<<< HEAD
// ── Lab Summary Card Component ───────────────────────────────────────────────

function LabSummaryCard({ onOpenLabReport }: { onOpenLabReport?: () => void }) {
  const snapshot = useSimStore(s => s.snapshot);
  const labInputs = useSimStore(s => s.labInputs);
  const apoBPanel = useSimStore(s => s.apoBPanel);

  const tcVal = labInputs.totalCholesterol;
  const ldlVal = Math.round(apoBPanel.ldl);
  const hdlVal = labInputs.hdl;
  const tgVal = labInputs.triglycerides;

  return (
    <div className="panel-card dash-cardiac-panel">
      <div className="dash-panel-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>LAB SUMMARY</span>
        {onOpenLabReport && (
          <button
            type="button"
            onClick={onOpenLabReport}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--accent)',
              fontSize: '11px',
              fontFamily: 'var(--font-ui)',
              fontWeight: 500,
              cursor: 'pointer',
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            View Details →
          </button>
        )}
      </div>
      <div className="dash-cardiac-body" style={{ padding: '8px var(--space-md)' }}>
        <div className="rp-cardiac-readouts">
          <div className="rp-readout-row">
            <span className="rp-readout-label">TOTAL CHOLESTEROL</span>
            <div className="rp-readout-right">
              <span className="rp-readout-value">{tcVal} mg/dL</span>
              <span
                className="rp-readout-tag"
                style={{
                  color: tcVal > 200 ? 'var(--alert-amber)' : 'var(--risk-low)',
                  background: tcVal > 200 ? 'rgba(216, 161, 59, 0.12)' : 'rgba(52, 199, 89, 0.12)',
                  borderColor: tcVal > 200 ? 'rgba(216, 161, 59, 0.25)' : 'rgba(52, 199, 89, 0.25)',
                }}
              >
                {tcVal > 200 ? 'Borderline' : 'Normal'}
              </span>
            </div>
          </div>
          <div className="rp-readout-row">
            <span className="rp-readout-label">LDL CHOLESTEROL</span>
            <div className="rp-readout-right">
              <span className="rp-readout-value">{ldlVal} mg/dL</span>
              <span
                className="rp-readout-tag"
                style={{
                  color: ldlVal > 100 ? 'var(--alert-amber)' : 'var(--risk-low)',
                  background: ldlVal > 100 ? 'rgba(216, 161, 59, 0.12)' : 'rgba(52, 199, 89, 0.12)',
                  borderColor: ldlVal > 100 ? 'rgba(216, 161, 59, 0.25)' : 'rgba(52, 199, 89, 0.25)',
                }}
              >
                {ldlVal > 100 ? 'Borderline' : 'Normal'}
              </span>
            </div>
          </div>
          <div className="rp-readout-row">
            <span className="rp-readout-label">HDL CHOLESTEROL</span>
            <div className="rp-readout-right">
              <span className="rp-readout-value">{hdlVal} mg/dL</span>
              <span
                className="rp-readout-tag"
                style={{
                  color: hdlVal < 40 ? 'var(--alert-amber)' : 'var(--risk-low)',
                  background: hdlVal < 40 ? 'rgba(216, 161, 59, 0.12)' : 'rgba(52, 199, 89, 0.12)',
                  borderColor: hdlVal < 40 ? 'rgba(216, 161, 59, 0.25)' : 'rgba(52, 199, 89, 0.25)',
                }}
              >
                {hdlVal < 40 ? 'Low' : 'Normal'}
              </span>
            </div>
          </div>
          <div className="rp-readout-row">
            <span className="rp-readout-label">TRIGLYCERIDES</span>
            <div className="rp-readout-right">
              <span className="rp-readout-value">{tgVal} mg/dL</span>
              <span
                className="rp-readout-tag"
                style={{
                  color: tgVal > 150 ? 'var(--alert-amber)' : 'var(--risk-low)',
                  background: tgVal > 150 ? 'rgba(216, 161, 59, 0.12)' : 'rgba(52, 199, 89, 0.12)',
                  borderColor: tgVal > 150 ? 'rgba(216, 161, 59, 0.25)' : 'rgba(52, 199, 89, 0.25)',
                }}
              >
                {tgVal > 150 ? 'Borderline' : 'Normal'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

interface DashboardHomeProps {
  onOpenLabReport?: () => void;
}

export function DashboardHome({ onOpenLabReport }: DashboardHomeProps) {
  const snapshot = useSimStore(s => s.snapshot);
  const riskResult = useSimStore(s => s.riskResult);
  const patientProfile = useSimStore(s => s.patientProfile);
  const activeProfile = useSimStore(s => s.activeProfile);
=======
// ── INTERHEART weight factors for display ────────────────────────────────────

const INTERHEART_FACTORS: { key: keyof typeof WEIGHTS; label: string }[] = [
  { key: 'apoB',          label: 'ApoB/ApoA1 Ratio' },
  { key: 'bloodPressure', label: 'Hypertension' },
  { key: 'smoking',       label: 'Smoking' },
  { key: 'stress',        label: 'Psychosocial Stress' },
  { key: 'heartRate',     label: 'Dyslipidaemia' },
];

// Max weight among displayed factors, for relative bar scaling
const MAX_WEIGHT = Math.max(...INTERHEART_FACTORS.map(f => WEIGHTS[f.key]));

// ── Component ────────────────────────────────────────────────────────────────

export function DashboardHome() {
  const snapshot = useSimStore(s => s.snapshot);
  const riskResult = useSimStore(s => s.riskResult);
  const patientProfile = useSimStore(s => s.patientProfile);
>>>>>>> origin/main
  const echonextResult = useSimStore(s => s.echonextResult);
  const runEchoNext = useSimStore(s => s.runEchoNext);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [lastInferredTime, setLastInferredTime] = useState<string | null>(null);

  const handleReinfer = () => {
    setIsAnalyzing(true);
    setTimeout(() => {
      runEchoNext();
      setIsAnalyzing(false);
      const now = new Date();
      setLastInferredTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 350);
  };

<<<<<<< HEAD
  const band = riskResult?.band ?? 'Low';
  const score = riskResult?.score ?? 0;
  const hr = snapshot?.heartRate ?? 0;
  const sys = snapshot?.systolic ?? 120;
  const dia = snapshot?.diastolic ?? 80;
=======
  const band  = riskResult?.band ?? 'Low';
  const score = riskResult?.score ?? 0;
  const hr    = snapshot?.heartRate ?? 0;
  const sys   = snapshot?.systolic ?? 120;
  const dia   = snapshot?.diastolic ?? 80;
>>>>>>> origin/main
  const hrvVal = snapshot?.hrv ?? 0;

  const bpInfo = classifyBP(sys, dia);
  const hrv = hrvStatusLabel(hrvVal);

  return (
    <div className="dashboard-home">
<<<<<<< HEAD

      {/* ── Top Row: 4 Stat Cards ──────────────────────────────────── */}
      <div className="dash-stat-grid">
        {/* Card 1: Risk Summary (replaces duplicate risk score — score is in right panel gauge) */}
        <div className="panel-card dash-stat-card">
          <span className="dash-stat-label">Risk Summary</span>
          <span className="dash-stat-value" style={{ color: getRiskColor(band), fontSize: '18px' }}>
            {band} Risk
          </span>
          <span className="dash-stat-sub" style={{ color: 'var(--text-secondary)', fontSize: '11px', lineHeight: '1.45', maxWidth: '200px' }}>
            {band === 'Low'
              ? 'Current cardiovascular risk indicators are generally within the low-risk range.'
              : band === 'Moderate'
                ? 'Some risk factors are elevated. Close monitoring and lifestyle adjustments are recommended.'
                : 'Multiple risk factors are significantly elevated. Urgent clinical review is recommended.'}
=======
      {/* ── Top Row: 4 Stat Cards ──────────────────────────────────── */}
      <div className="dash-stat-grid">
        {/* Card 1: Current Risk Score */}
        <div className="panel-card dash-stat-card">
          <span className="dash-stat-label">Current Risk Score</span>
          <span className="dash-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
            {Math.round(score)}
          </span>
          <span className="dash-stat-sub" style={{ color: getRiskColor(band) }}>
            {band} Risk
>>>>>>> origin/main
          </span>
        </div>

        {/* Card 2: Heart Rate */}
        <div className="panel-card dash-stat-card">
<<<<<<< HEAD
          <span className="dash-stat-label">Heart Rate (HR)</span>
=======
          <span className="dash-stat-label">Heart Rate</span>
>>>>>>> origin/main
          <span className="dash-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
            {hr} <span className="dash-stat-unit">BPM</span>
          </span>
          <span className="dash-stat-sub" style={{ color: 'var(--text-secondary)' }}>
<<<<<<< HEAD
            Normal Sinus Rhythm (NSR)
=======
            NSR
>>>>>>> origin/main
          </span>
          <RangeIndicator rangeKey="heartRate" value={hr} />
        </div>

        {/* Card 3: Blood Pressure */}
        <div className="panel-card dash-stat-card">
<<<<<<< HEAD
          <span className="dash-stat-label">Blood Pressure (BP)</span>
=======
          <span className="dash-stat-label">Blood Pressure</span>
>>>>>>> origin/main
          <span className="dash-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
            {sys}/{dia} <span className="dash-stat-unit">mmHg</span>
          </span>
          <span className="dash-stat-sub" style={{ color: bpInfo.color }}>
            {bpInfo.label} ({bpInfo.shortLabel})
          </span>
          <div style={{ marginTop: 'var(--space-xs)', display: 'flex', flexDirection: 'column', gap: 'var(--space-xs)' }}>
            <RangeIndicator rangeKey="systolicBP" value={sys} />
            <RangeIndicator rangeKey="diastolicBP" value={dia} />
          </div>
        </div>

        {/* Card 4: HRV RMSSD */}
        <div className="panel-card dash-stat-card">
<<<<<<< HEAD
          <span className="dash-stat-label">Heart Rate Variability (RMSSD)</span>
=======
          <span className="dash-stat-label">HRV RMSSD</span>
>>>>>>> origin/main
          <span className="dash-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
            {Math.round(hrvVal)} <span className="dash-stat-unit">ms</span>
          </span>
          <span className="dash-stat-sub" style={{ color: hrv.color }}>
            {hrv.label}
          </span>
          <RangeIndicator rangeKey="hrv" value={hrvVal} />
        </div>
      </div>

<<<<<<< HEAD
      {/* ── CT Biomarker Readouts (FAI & CAC) ─────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 'var(--space-md)',
        }}
      >
        <FaiCard />
        <CacCard />
      </div>

      {/* ── 7-Day Cardiovascular Risk Trend ───────────────────────── */}
      <CadRiskTrendBar />

      {/* ── Lower-Middle Area: Cardiac Readouts & Lab Summary Grid ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 'var(--space-md)',
        }}
      >
        <div className="panel-card dash-cardiac-panel">
          <div className="dash-panel-header">CARDIAC READOUTS</div>
          <div className="dash-cardiac-body">
            <CardiacReadouts />
          </div>
        </div>

        <LabSummaryCard onOpenLabReport={onOpenLabReport} />
      </div>

=======
>>>>>>> origin/main
      {/* ── EchoNext 1D ResNet-34 Diagnostic Card ─────────────────── */}
      <div
        className="panel-card"
        style={{
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '9px',
              height: '9px',
              borderRadius: '50%',
              background: echonextResult.detectedClasses.includes('NORM') ? 'var(--risk-low)' : 'var(--risk-high)',
              boxShadow: echonextResult.detectedClasses.includes('NORM') ? '0 0 8px var(--risk-low)' : '0 0 8px var(--risk-high)',
            }}
          />
          <div>
            <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', letterSpacing: '0.05em' }}>
              ECHONEXT 1D RESNET-34 DEEP LEARNING (IN-APP)
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>Classified:</span>
              {echonextResult.detectedClasses.map(cls => (
                <span
                  key={cls}
                  style={{
                    background: cls === 'NORM' ? 'rgba(52, 199, 89, 0.2)' : 'rgba(217, 83, 79, 0.2)',
                    color: cls === 'NORM' ? 'var(--risk-low)' : 'var(--risk-high)',
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    padding: '1px 6px',
                    borderRadius: '3px',
                    fontWeight: 700,
                  }}
                >
                  {cls}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
<<<<<<< HEAD
            <span style={{ color: 'var(--text-secondary)' }}>Structural Heart Disease (SHD) Index: </span>
=======
            <span style={{ color: 'var(--text-secondary)' }}>SHD Index: </span>
>>>>>>> origin/main
            <strong style={{ color: echonextResult.predictions.SHD >= 0.3 ? 'var(--risk-high)' : 'var(--accent)' }}>
              {(echonextResult.predictions.SHD * 100).toFixed(0)}%
            </strong>
          </div>
          {lastInferredTime && (
            <span style={{ fontSize: '10px', color: 'var(--risk-low)', fontFamily: 'var(--font-mono)' }}>
              ✓ {lastInferredTime}
            </span>
          )}
          <button
            onClick={handleReinfer}
            disabled={isAnalyzing}
            style={{
              background: isAnalyzing ? 'var(--accent)' : 'var(--surface-alt)',
              border: '1px solid var(--border)',
              borderRadius: '5px',
              padding: '4px 12px',
              fontSize: '11px',
              color: isAnalyzing ? '#000' : 'var(--text-primary)',
              cursor: isAnalyzing ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: isAnalyzing ? 600 : 400,
              transition: 'all 0.2s ease',
            }}
          >
            {isAnalyzing ? (
              <>
                <span className="animate-spin" style={{ display: 'inline-block' }}>◌</span>
                Analyzing...
              </>
            ) : (
              <>
                <span>⚡</span>
                Re-Infer
              </>
            )}
          </button>
        </div>
      </div>

<<<<<<< HEAD
=======
      {/* ── CT Biomarker Readouts (FAI & CAC) ─────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 'var(--space-md)',
          marginBottom: 'var(--space-md)',
        }}
      >
        <FaiCard />
        <CacCard />
      </div>

      {/* ── Cardiac Readouts ─────────────────────────────────────── */}
      <div className="panel-card dash-cardiac-panel">
        <div className="dash-panel-header">CARDIAC READOUTS</div>
        <div className="dash-cardiac-body">
          <CardiacReadouts />
        </div>
      </div>

      {/* ── Bottom Row: INTERHEART Weights ───────────────────────── */}
      <div className="dash-summary-row">
        <div className="panel-card dash-interheart-panel">
          <div className="dash-panel-header">INTERHEART WEIGHTS</div>
          <div className="dash-interheart-list">
            {INTERHEART_FACTORS.map(({ key, label }) => {
              const weight = WEIGHTS[key];
              const pct = (weight / MAX_WEIGHT) * 100;
              return (
                <div key={key} className="dash-interheart-row">
                  <span className="dash-interheart-name">{label}</span>
                  <div className="dash-interheart-bar-track">
                    <div
                      className="dash-interheart-bar-fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="dash-interheart-val">{weight.toFixed(2)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

>>>>>>> origin/main
      {/* ── CVD Disease Info Panel (only renders when CVD scenario is active) ── */}
      <CVDInfoPanel />
    </div>
  );
}
