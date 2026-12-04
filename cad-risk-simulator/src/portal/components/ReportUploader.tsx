/**
 * Upload → OCR → classify → group.
 * OCR runs in the browser (pdf.js text layer, Tesseract.js for images and
 * scanned pages) using the project's existing clinicalExtractor; the server
 * then classifies the report type and groups every value.
 */
import { useRef, useState } from 'react';
import { CheckCircle2, UploadCloud } from 'lucide-react';
import { parseReportFile } from '../../services/reportParser';
import { api, type Report, type RiskResult } from '../api';
import { GroupedData, ReportHeader } from './ReportView';

interface Job { name: string; progress: number; status: string; error?: string; report?: Report }

export function ReportUploader({ patientId, onUploaded }: { patientId?: string; onUploaded?: (r: Report, risk: RiskResult) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [over, setOver] = useState(false);
  const [last, setLast] = useState<Report | null>(null);

  const update = (i: number, patch: Partial<Job>) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...patch } : j)));

  const handle = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const base = jobs.length;
    setJobs((js) => [...js, ...list.map((f) => ({ name: f.name, progress: 0, status: 'Waiting…' }))]);
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      const idx = base + i;
      try {
        update(idx, { status: 'Reading report…', progress: 3 });
        const res = await parseReportFile(file, (p, s) => update(idx, { progress: Math.min(92, p), status: s }));
        update(idx, { progress: 94, status: 'Classifying report and grouping values…' });
        const form = new FormData();
        form.append('file', file);
        const isPdf = /\.pdf$/i.test(file.name);
        const isImg = /\.(png|jpe?g|webp)$/i.test(file.name);
        form.append('payload', JSON.stringify({
          patientId,
          rawText: res.rawText,
          fields: res.fields,
          parameterDetails: res.parameterDetails,
          patientName: res.patientName,
          reportDate: res.reportDate,
          facilityName: res.facilityName,
          pagesProcessed: res.pagesProcessed,
          ocrEngine: isImg ? 'Tesseract.js OCR' : isPdf ? 'PDF.js text layer + Tesseract.js OCR' : 'plain text',
        }));
        const out = await api<{ report: Report; risk: RiskResult }>('/reports', { form });
        update(idx, { progress: 100, status: `${out.report.classification.label} · ${out.report.parameterCount} values`, report: out.report });
        setLast(out.report);
        onUploaded?.(out.report, out.risk);
      } catch (e: any) {
        update(idx, { error: e.message || 'Upload failed', status: 'Failed', progress: 100 });
      }
    }
  };

  return (
    <div>
      <div
        className={`cc-drop${over ? ' over' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
      >
        <UploadCloud size={30} color="var(--cc-primary)" />
        <b>Drop reports here or click to choose</b>
        <span className="muted">PDF, JPG, PNG or TXT · blood tests, ECG, 2D-echo, TMT, CT coronary · up to 15 MB</span>
        <input ref={inputRef} type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" onChange={(e) => { if (e.target.files) handle(e.target.files); e.target.value = ''; }} />
      </div>

      {jobs.length > 0 && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {jobs.map((j, i) => (
            <div key={i}>
              <div className="cc-split" style={{ fontSize: 13 }}>
                <span style={{ fontWeight: 600, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  {j.report && <CheckCircle2 size={15} color="var(--cc-low)" />}{j.name}
                </span>
                <span className="muted" style={{ color: j.error ? 'var(--cc-high)' : undefined }}>{j.error || j.status}</span>
              </div>
              <div className="cc-progress" style={{ marginTop: 5 }}>
                <span style={{ width: `${j.progress}%`, background: j.error ? 'var(--cc-high)' : j.report ? 'var(--cc-low)' : undefined }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {last && (
        <div style={{ marginTop: 18 }}>
          <div className="cc-label" style={{ marginBottom: 8 }}>Latest upload — extracted and grouped</div>
          <ReportHeader report={last} />
          <div style={{ marginTop: 10 }}><GroupedData report={last} /></div>
        </div>
      )}
    </div>
  );
}
