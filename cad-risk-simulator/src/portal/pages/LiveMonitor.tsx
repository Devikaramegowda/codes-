/**
 * Real-time vitals for the patient.
 * Sources:
 *   • Wearable simulator   – the project's existing 7-layer sensor pipeline
 *                            (ECG + PPG + BP + stress generators → features).
 *   • Bluetooth monitor    – any standard BLE heart-rate strap / watch
 *                            (GATT Heart Rate Service 0x180D) via Web Bluetooth.
 *   • Manual entry         – BP machine / pulse oximeter readings typed in.
 * Readings are streamed to the server every 5 s with a 3-second ECG strip, so
 * the assigned doctor sees them live.
 */
import { useEffect, useRef, useState } from 'react';
import { Activity, Bluetooth, Cpu, Droplet, Gauge, HeartPulse, PenLine, Play, Square, Thermometer } from 'lucide-react';
import { usePipeline } from '../../hooks/usePipeline';
import { useSimStore } from '../../store/simStore';
import { SCENARIO_PRESETS } from '../../presets';
import { api } from '../api';
import { Badge, Card, Vital, ago } from '../components/ui';
import { EcgMonitor, buildEcgStrip } from '../components/EcgMonitor';

type Source = 'simulator' | 'ble' | 'manual';
interface Reading { heartRate?: number; pulse?: number; spo2?: number; systolic?: number; diastolic?: number; hrv?: number; stSegment?: number; qtc?: number; temperature?: number; respRate?: number }

function SimulatorSource({ onReading, preset }: { onReading: (r: Reading) => void; preset: string }) {
  usePipeline();
  const applyProfile = useSimStore((s) => s.applyProfile);
  useEffect(() => { applyProfile(preset); }, [preset, applyProfile]);
  useEffect(() => {
    let spo2 = 97.5;
    const t = setInterval(() => {
      const s = useSimStore.getState().snapshot;
      if (!s) return;
      spo2 = Math.max(93, Math.min(99.5, spo2 + (Math.random() - 0.5) * 0.6));
      onReading({
        heartRate: Math.round(s.heartRate),
        pulse: Math.round(s.heartRate + (Math.random() - 0.5) * 2),
        systolic: Math.round(s.systolic),
        diastolic: Math.round(s.diastolic),
        hrv: Math.round(s.hrv),
        stSegment: Number(s.stSegment.toFixed(3)),
        qtc: Math.round(s.qtcBazett),
        spo2: Number(spo2.toFixed(0)),
      });
    }, 1000);
    return () => clearInterval(t);
  }, [onReading]);
  return null;
}

/** Parses the BLE Heart Rate Measurement characteristic (0x2A37). */
function parseHeartRate(v: DataView) {
  const flags = v.getUint8(0);
  const hr16 = flags & 0x1;
  const hr = hr16 ? v.getUint16(1, true) : v.getUint8(1);
  let offset = hr16 ? 3 : 2;
  if (flags & 0x8) offset += 2; // energy expended
  const rr: number[] = [];
  if (flags & 0x10) for (; offset + 1 < v.byteLength; offset += 2) rr.push((v.getUint16(offset, true) / 1024) * 1000);
  return { hr, rr };
}

export function LiveMonitor({ doctorName }: { doctorName?: string }) {
  const [source, setSource] = useState<Source>('simulator');
  const [preset, setPreset] = useState('healthy-baseline');
  const [reading, setReading] = useState<Reading>({});
  const [streaming, setStreaming] = useState(false);
  const [sent, setSent] = useState(0);
  const [lastSent, setLastSent] = useState<string>();
  const [error, setError] = useState('');
  const [bleName, setBleName] = useState('');
  const bleRef = useRef<any>(null);
  const readingRef = useRef(reading);
  readingRef.current = reading;
  const rrRef = useRef<number[]>([]);

  // stream to server every 5 s
  useEffect(() => {
    if (!streaming) return;
    const push = async () => {
      const r = readingRef.current;
      if (!r.heartRate) return;
      try {
        const ecgStrip = buildEcgStrip(3, { heartRate: r.heartRate, stSegment: r.stSegment, qtInterval: r.qtc });
        await api('/vitals', { body: { readings: [{ ...r, source, ecgStrip, ecgSampleRate: 250, recordedAt: new Date().toISOString() }] } });
        setSent((n) => n + 1);
        setLastSent(new Date().toISOString());
        setError('');
      } catch (e: any) {
        setError(e.message);
      }
    };
    push();
    const t = setInterval(push, 5000);
    return () => clearInterval(t);
  }, [streaming, source]);

  // disconnect BLE when leaving
  useEffect(() => () => { try { bleRef.current?.gatt?.disconnect(); } catch { /* ignore */ } }, []);

  const connectBle = async () => {
    setError('');
    const bt = (navigator as any).bluetooth;
    if (!bt) return setError('Web Bluetooth is not available in this browser. Use Chrome or Edge on desktop/Android over https or localhost.');
    try {
      const device = await bt.requestDevice({ filters: [{ services: ['heart_rate'] }] });
      bleRef.current = device;
      setBleName(device.name || 'Heart-rate monitor');
      const server = await device.gatt.connect();
      const svc = await server.getPrimaryService('heart_rate');
      const ch = await svc.getCharacteristic('heart_rate_measurement');
      await ch.startNotifications();
      ch.addEventListener('characteristicvaluechanged', (ev: any) => {
        const { hr, rr } = parseHeartRate(ev.target.value);
        if (rr.length) rrRef.current = [...rrRef.current, ...rr].slice(-30);
        // RMSSD from RR intervals = real HRV
        const rrs = rrRef.current;
        let hrv: number | undefined;
        if (rrs.length > 3) {
          let sum = 0;
          for (let i = 1; i < rrs.length; i++) sum += (rrs[i] - rrs[i - 1]) ** 2;
          hrv = Math.round(Math.sqrt(sum / (rrs.length - 1)));
        }
        setReading((r) => ({ ...r, heartRate: hr, pulse: hr, hrv }));
      });
      device.addEventListener('gattserverdisconnected', () => { setBleName(''); setStreaming(false); });
    } catch (e: any) {
      if (e?.name !== 'NotFoundError') setError(e.message || 'Could not connect to the device.');
    }
  };

  const [manual, setManual] = useState<Record<string, string>>({ heartRate: '', spo2: '', systolic: '', diastolic: '', temperature: '', respRate: '' });
  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const r: Reading = {};
    for (const [k, v] of Object.entries(manual)) if (v !== '') (r as any)[k] = Number(v);
    if (!r.heartRate && !r.systolic && !r.spo2) return setError('Enter at least heart rate, blood pressure or SpO₂.');
    try {
      await api('/vitals', { body: { readings: [{ ...r, pulse: r.heartRate, source: 'manual' }] } });
      setReading(r);
      setSent((n) => n + 1);
      setLastSent(new Date().toISOString());
      setError('');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const hrColor = reading.heartRate && (reading.heartRate > 100 || reading.heartRate < 50) ? 'var(--cc-high)' : undefined;
  const bpColor = reading.systolic && reading.systolic >= 140 ? 'var(--cc-high)' : reading.systolic && reading.systolic >= 130 ? 'var(--cc-mod)' : undefined;

  return (
    <div className="cc-content" style={{ padding: 0 }}>
      {source === 'simulator' && <SimulatorSource onReading={setReading} preset={preset} />}

      <Card
        title="Data source"
        sub="Choose where your real-time readings come from"
        actions={source !== 'manual' && (
          streaming
            ? <button className="cc-btn danger" onClick={() => setStreaming(false)}><Square size={14} />Stop sharing</button>
            : <button className="cc-btn heart" disabled={!reading.heartRate} onClick={() => setStreaming(true)}><Play size={14} />Share live with {doctorName || 'my doctor'}</button>
        )}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div className="cc-seg" role="tablist">
            <button className={source === 'simulator' ? 'active' : ''} onClick={() => { setSource('simulator'); setStreaming(false); }}><Cpu size={14} />Wearable simulator</button>
            <button className={source === 'ble' ? 'active' : ''} onClick={() => { setSource('ble'); setStreaming(false); setReading({}); }}><Bluetooth size={14} />Bluetooth monitor</button>
            <button className={source === 'manual' ? 'active' : ''} onClick={() => { setSource('manual'); setStreaming(false); }}><PenLine size={14} />Manual entry</button>
          </div>
          {source === 'simulator' && (
            <select value={preset} onChange={(e) => setPreset(e.target.value)} style={{ width: 'auto', minWidth: 260 }} aria-label="Simulated condition">
              <optgroup label="Healthy">{SCENARIO_PRESETS.filter((p) => p.category === 'healthy').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              <optgroup label="Coronary artery disease">{SCENARIO_PRESETS.filter((p) => p.category === 'cad').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
            </select>
          )}
          {source === 'ble' && (bleName
            ? <Badge kind="live" dot pulse>Connected: {bleName}</Badge>
            : <button className="cc-btn ghost" onClick={connectBle}><Bluetooth size={14} />Connect heart-rate monitor</button>)}
          {streaming && <Badge kind="live" dot pulse>Live · {sent} sent · last {ago(lastSent)}</Badge>}
        </div>
        {error && <div className="cc-error" style={{ marginTop: 12, marginBottom: 0 }}>{error}</div>}
        {source === 'simulator' && <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>The simulator runs the project's sensor pipeline (ECG, PPG, BP and stress generators → feature extraction → fusion). Pick a condition to see how the readings change.</p>}
        {source === 'ble' && <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>Works with chest straps and watches that broadcast the standard Bluetooth Heart Rate service (Polar, Garmin HRM, Coospo, many smart-bands). HRV is computed from beat-to-beat RR intervals when the device sends them.</p>}
      </Card>

      {source === 'manual' && (
        <Card title="Enter a reading" sub="From a BP machine, pulse oximeter or thermometer">
          <form onSubmit={saveManual}>
            <div className="cc-grid-3">
              <div className="cc-field"><label>Heart rate / pulse (bpm)</label><input type="number" min={20} max={250} value={manual.heartRate} onChange={(e) => setManual({ ...manual, heartRate: e.target.value })} /></div>
              <div className="cc-field"><label>Systolic BP (mmHg)</label><input type="number" min={60} max={260} value={manual.systolic} onChange={(e) => setManual({ ...manual, systolic: e.target.value })} /></div>
              <div className="cc-field"><label>Diastolic BP (mmHg)</label><input type="number" min={30} max={160} value={manual.diastolic} onChange={(e) => setManual({ ...manual, diastolic: e.target.value })} /></div>
              <div className="cc-field"><label>SpO₂ (%)</label><input type="number" min={50} max={100} value={manual.spo2} onChange={(e) => setManual({ ...manual, spo2: e.target.value })} /></div>
              <div className="cc-field"><label>Temperature (°F)</label><input type="number" step="0.1" min={90} max={110} value={manual.temperature} onChange={(e) => setManual({ ...manual, temperature: e.target.value })} /></div>
              <div className="cc-field"><label>Respiratory rate (/min)</label><input type="number" min={4} max={60} value={manual.respRate} onChange={(e) => setManual({ ...manual, respRate: e.target.value })} /></div>
            </div>
            <button className="cc-btn">Save reading</button>
            {lastSent && <span className="muted" style={{ marginLeft: 10 }}>Saved {ago(lastSent)}</span>}
          </form>
        </Card>
      )}

      <div className="cc-cols c4">
        <Vital icon={<HeartPulse size={14} color="var(--cc-heart)" />} label="Heart rate" value={reading.heartRate} unit="bpm" color={hrColor} sub="Normal 60–100" />
        <Vital icon={<Activity size={14} color="var(--cc-teal)" />} label="Pulse" value={reading.pulse} unit="bpm" sub={reading.hrv ? `HRV ${reading.hrv} ms` : 'Peripheral pulse'} />
        <Vital icon={<Gauge size={14} color="var(--cc-primary)" />} label="Blood pressure" value={reading.systolic ? `${reading.systolic}/${reading.diastolic}` : undefined} unit="mmHg" color={bpColor} sub="Target < 130/80" />
        <Vital icon={<Droplet size={14} color="var(--cc-primary)" />} label="SpO₂" value={reading.spo2} unit="%" sub={source === 'simulator' ? 'Estimated' : 'Normal ≥ 95'} />
      </div>

      {source !== 'manual' && (
        <Card title="ECG" sub={source === 'simulator' ? `Lead II · ST ${reading.stSegment ?? 0} mV · QTc ${reading.qtc ?? '—'} ms` : 'Rendered from your live heart rate'}>
          {reading.heartRate
            ? <EcgMonitor heartRate={reading.heartRate} stSegment={reading.stSegment} qtInterval={reading.qtc} height={210} />
            : <div className="muted">{source === 'ble' ? 'Connect a device to start.' : 'Starting sensors…'}</div>}
        </Card>
      )}
      {source === 'manual' && reading.temperature && (
        <Vital icon={<Thermometer size={14} />} label="Temperature" value={reading.temperature} unit="°F" />
      )}
    </div>
  );
}
