/**
 * ECG monitor drawn on standard ECG paper (25 mm/s, 10 mm/mV).
 *
 *  • If a recorded strip is given (250 Hz samples uploaded by the patient's
 *    live session) it is played back in a loop.
 *  • Otherwise the waveform is rendered with the project's existing
 *    sum-of-Gaussians ECG generator, driven by the patient's actual heart
 *    rate, ST-segment and QT values.
 */
import { useEffect, useRef } from 'react';
import { generateECG } from '../../hal/generators/ecgGenerator';

const FS = 250; // samples per second

export interface EcgMonitorProps {
  heartRate?: number;
  stSegment?: number; // mV
  qtInterval?: number; // ms
  rhythm?: 'sinus' | 'afib';
  strip?: number[];
  seconds?: number;
  height?: number;
  label?: string;
  paused?: boolean;
}

export function EcgMonitor({ heartRate = 72, stSegment = 0, qtInterval = 400, rhythm = 'sinus', strip, seconds = 6, height = 200, label = 'Lead II', paused }: EcgMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const params = useRef({ heartRate, stSegment, qtInterval, rhythm, strip });
  params.current = { heartRate, stSegment, qtInterval, rhythm, strip };
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const N = seconds * FS;
    const buf = new Float32Array(N).fill(NaN);
    let ptr = 0;
    let queue: number[] = [];
    let stripPos = 0;
    let raf = 0;
    let last = performance.now();
    let carry = 0;
    let W = 0;
    let H = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      W = canvas.clientWidth;
      H = height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const refill = () => {
      const p = params.current;
      if (p.strip && p.strip.length > FS) {
        const chunk: number[] = [];
        for (let i = 0; i < FS; i++) {
          chunk.push(p.strip[stripPos % p.strip.length]);
          stripPos++;
        }
        queue.push(...chunk);
      } else {
        const hr = Math.max(30, Math.min(200, p.heartRate || 72));
        const ecg = generateECG({ heartRate: hr, stElevation: p.stSegment || 0, qtInterval: p.qtInterval || 400, rhythm: p.rhythm, noiseLevel: 0.015 });
        queue.push(...ecg.waveform);
      }
    };

    const drawGrid = (pxPerMm: number) => {
      ctx.fillStyle = '#fff5f6';
      ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = 1;
      for (let x = 0, i = 0; x <= W; x += pxPerMm, i++) {
        ctx.strokeStyle = i % 5 === 0 ? '#f0b3bf' : '#fadbe1';
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, H);
        ctx.stroke();
      }
      for (let y = H, i = 0; y >= 0; y -= pxPerMm, i++) {
        ctx.strokeStyle = i % 5 === 0 ? '#f0b3bf' : '#fadbe1';
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
        ctx.stroke();
      }
    };

    const frame = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (!pausedRef.current) {
        carry += dt * FS;
        let n = Math.floor(carry);
        carry -= n;
        while (n-- > 0) {
          if (!queue.length) refill();
          buf[ptr] = queue.shift() as number;
          ptr = (ptr + 1) % N;
        }
      }

      const pxPerMm = W / (seconds * 25);
      drawGrid(pxPerMm);
      const baseline = H * 0.58;
      const pxPerMv = 10 * pxPerMm;

      // calibration pulse (1 mV, 0.2 s)
      ctx.strokeStyle = '#3b0a14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(2, baseline);
      ctx.lineTo(2 + pxPerMm, baseline);
      ctx.lineTo(2 + pxPerMm, baseline - pxPerMv);
      ctx.lineTo(2 + 6 * pxPerMm, baseline - pxPerMv);
      ctx.lineTo(2 + 6 * pxPerMm, baseline);
      ctx.lineTo(2 + 7 * pxPerMm, baseline);
      ctx.stroke();

      ctx.strokeStyle = '#1b1b1f';
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      const gap = Math.round(FS * 0.12);
      for (let i = 0; i < N; i++) {
        const v = buf[i];
        const distAhead = (i - ptr + N) % N;
        if (Number.isNaN(v) || distAhead < gap) {
          pen = false;
          continue;
        }
        const x = (i / N) * W;
        const y = baseline - v * pxPerMv;
        if (!pen) {
          ctx.moveTo(x, y);
          pen = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [seconds, height]);

  return (
    <div className="cc-ecg">
      <canvas ref={canvasRef} style={{ height }} aria-label={`ECG ${label} at ${heartRate} beats per minute`} />
      <div className="cc-ecg-tag">{label}</div>
      <div className="cc-ecg-meta">25 mm/s · 10 mm/mV · {Math.round(heartRate)} bpm</div>
    </div>
  );
}

/** Builds a 250 Hz strip of `seconds` length for uploading with a vitals reading. */
export function buildEcgStrip(seconds: number, p: { heartRate: number; stSegment?: number; qtInterval?: number; rhythm?: 'sinus' | 'afib' }) {
  const out: number[] = [];
  while (out.length < seconds * FS) {
    out.push(...generateECG({ heartRate: p.heartRate, stElevation: p.stSegment || 0, qtInterval: p.qtInterval || 400, rhythm: p.rhythm, noiseLevel: 0.015 }).waveform);
  }
  return out.slice(0, seconds * FS).map((v) => Number(v.toFixed(3)));
}
