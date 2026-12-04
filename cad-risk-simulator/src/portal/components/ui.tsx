import React from 'react';
import { X } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function riskClass(band?: string) {
  if (band === 'Very High') return 'veryhigh';
  if (band === 'High') return 'high';
  if (band === 'Moderate') return 'moderate';
  return 'low';
}

export function riskColor(band?: string) {
  if (band === 'Very High') return 'var(--cc-vhigh)';
  if (band === 'High') return 'var(--cc-high)';
  if (band === 'Moderate') return 'var(--cc-mod)';
  return 'var(--cc-low)';
}

export function Card({ title, sub, actions, children, className, bodyClass, style }: {
  title?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode;
  className?: string; bodyClass?: string; style?: React.CSSProperties;
}) {
  return (
    <section className={cx('cc-card', className)} style={style}>
      {(title || actions) && (
        <header className="cc-card-h">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{actions}</div>}
        </header>
      )}
      <div className={bodyClass ?? 'cc-card-b'}>{children}</div>
    </section>
  );
}

export function Badge({ kind = 'neutral', children, dot, pulse }: { kind?: string; children: React.ReactNode; dot?: boolean; pulse?: boolean }) {
  return (
    <span className={cx('cc-badge', kind)}>
      {dot && <span className={cx('cc-dot', pulse && 'pulse')} />}
      {children}
    </span>
  );
}

export function RiskBadge({ band, score }: { band?: string; score?: number }) {
  return <Badge kind={riskClass(band)}>{band ?? '—'}{score !== undefined ? ` · ${score}` : ''}</Badge>;
}

export function FlagBadge({ flag }: { flag: string }) {
  const label = flag === 'high' ? 'High' : flag === 'low' ? 'Low' : flag === 'borderline' ? 'Borderline' : 'Normal';
  return <Badge kind={flag === 'normal' ? 'normal' : flag === 'borderline' ? 'borderline' : 'high'}>{label}</Badge>;
}

export function Stat({ label, value, unit, detail, color }: { label: string; value: React.ReactNode; unit?: string; detail?: React.ReactNode; color?: string }) {
  return (
    <div className="cc-card cc-stat">
      <div className="k">{label}</div>
      <div className="v" style={color ? { color } : undefined}>{value}{unit && <small>{unit}</small>}</div>
      {detail && <div className="d">{detail}</div>}
    </div>
  );
}

export function Vital({ icon, label, value, unit, sub, color }: { icon?: React.ReactNode; label: string; value: React.ReactNode; unit?: string; sub?: React.ReactNode; color?: string }) {
  return (
    <div className="cc-card cc-vital">
      <div className="k">{icon}{label}</div>
      <div className="v" style={color ? { color } : undefined}>{value ?? '—'}{unit && <small>{unit}</small>}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="cc-loading">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <div className="cc-spinner" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="cc-empty">
      {icon}
      <b>{title}</b>
      {children && <div>{children}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="cc-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cc-modal" style={wide ? { maxWidth: 1000 } : undefined} role="dialog" aria-modal="true">
        <div className="cc-card-h" style={{ position: 'sticky', top: 0, background: 'var(--cc-surface)', zIndex: 1 }}>
          <h3>{title}</h3>
          <button className="cc-btn ghost sm" onClick={onClose} aria-label="Close"><X size={15} /></button>
        </div>
        <div className="cc-card-b">{children}</div>
      </div>
    </div>
  );
}

export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const ago = (iso?: string) => {
  if (!iso) return '—';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
export const initials = (name = '') => name.replace(/^Dr\.?\s*/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

const SOURCE_LABELS: Record<string, string> = {
  simulator: 'Wearable simulator',
  ble: 'Bluetooth monitor',
  manual: 'Entered manually',
  camera: 'Camera',
  'dataset-seed': 'Demo data',
};
/** Friendly name for where a vitals reading came from. */
export const sourceLabel = (s?: string) => (s ? SOURCE_LABELS[s] ?? s : '—');
