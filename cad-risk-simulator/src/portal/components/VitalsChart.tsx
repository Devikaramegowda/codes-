/**
 * Vitals trend — small multiples (one unit per chart, never a dual axis):
 *   heart rate (bpm) · blood pressure (mmHg, systolic + diastolic) · SpO₂ (%)
 * Series colours validated with the dataviz palette checker (light surface).
 */
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Vital } from '../api';

const C = { hr: '#c8102e', sys: '#3a66c4', dia: '#0b9a93', spo2: '#3a66c4' };
const axis = { fontSize: 11, fill: '#8390a6' };

function fmtTick(iso: string, spanMs: number) {
  const d = new Date(iso);
  return spanMs > 36 * 3600e3
    ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
    : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function Mini({ title, unit, data, lines, domain, span }: {
  title: string; unit: string; data: any[]; span: number;
  lines: { key: string; name: string; color: string }[]; domain: [number | 'auto', number | 'auto'];
}) {
  return (
    <div>
      <div className="cc-label" style={{ marginBottom: 4 }}>{title} <span className="muted" style={{ fontWeight: 500 }}>({unit})</span></div>
      <div style={{ height: 150 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 10, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="#eef1f6" vertical={false} />
            <XAxis dataKey="t" tick={axis} tickLine={false} axisLine={{ stroke: '#e2e7ef' }} minTickGap={40} tickFormatter={(v) => fmtTick(v, span)} />
            <YAxis tick={axis} tickLine={false} axisLine={false} domain={domain} allowDecimals={false} />
            <Tooltip
              labelFormatter={(v) => new Date(String(v)).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              formatter={(v: any, n: any) => [`${v} ${unit}`, n]}
              contentStyle={{ borderRadius: 8, border: '1px solid #e2e7ef', fontSize: 12 }}
              cursor={{ stroke: '#c7cfdc' }}
            />
            {lines.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: '#46536a' }} />}
            {lines.map((l) => (
              <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function VitalsChart({ vitals, maxPoints = 200 }: { vitals: Vital[]; maxPoints?: number }) {
  const data = vitals.slice(-maxPoints).map((v) => ({ t: v.recordedAt, hr: v.heartRate, sys: v.systolic, dia: v.diastolic, spo2: v.spo2 }));
  if (!data.length) return <div className="muted">No readings yet.</div>;
  const span = new Date(data[data.length - 1].t).getTime() - new Date(data[0].t).getTime();
  return (
    <div className="cc-cols c3">
      <Mini title="Heart rate" unit="bpm" data={data} span={span} domain={['auto', 'auto']} lines={[{ key: 'hr', name: 'Heart rate', color: C.hr }]} />
      <Mini title="Blood pressure" unit="mmHg" data={data} span={span} domain={['auto', 'auto']} lines={[{ key: 'sys', name: 'Systolic', color: C.sys }, { key: 'dia', name: 'Diastolic', color: C.dia }]} />
      <Mini title="Oxygen saturation" unit="%" data={data} span={span} domain={[85, 100]} lines={[{ key: 'spo2', name: 'SpO₂', color: C.spo2 }]} />
    </div>
  );
}
