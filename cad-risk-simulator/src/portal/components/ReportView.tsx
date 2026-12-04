import { useState } from 'react';
import { Droplet, Eye, FileText, HeartPulse, ScanLine, Trash2 } from 'lucide-react';
import { openReportFile, type Report } from '../api';
import { Badge, FlagBadge, Modal, fmtDate, fmtDateTime } from './ui';

export function reportIcon(r: Report) {
  const c = r.classification?.category || '';
  if (r.classification?.isBloodReport) return <Droplet size={18} />;
  if (/imaging/i.test(c)) return <ScanLine size={18} />;
  if (/cardiac/i.test(c)) return <HeartPulse size={18} />;
  return <FileText size={18} />;
}

/** One organised data sheet per report: every value, grouped, flagged. */
export function GroupedData({ report }: { report: Report }) {
  return (
    <div>
      {report.groups.map((g) => (
        <div className="cc-group" key={g.group}>
          <div className="cc-group-h">
            <span>{g.group}</span>
            <span className="muted" style={{ fontWeight: 500, fontSize: 12 }}>{g.items.length} item{g.items.length === 1 ? '' : 's'}</span>
          </div>
          <div className="cc-table-wrap">
            <table className="cc-table">
              <thead>
                <tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference</th><th>Status</th></tr>
              </thead>
              <tbody>
                {g.items.map((it) => (
                  <tr key={it.name} className={`flag-${it.flag}`}>
                    <td>{it.name}{it.verified && <span title="Confirmed by the cardio extractor" className="muted"> ✓</span>}</td>
                    <td className="num val">{Array.isArray(it.value) ? it.value.join(', ') : String(it.value)}</td>
                    <td className="muted">{it.unit || ''}</td>
                    <td className="muted mono" style={{ fontSize: 12 }}>{it.referenceRange || ''}</td>
                    <td>{g.group === 'Patient Details' ? '' : <FlagBadge flag={it.flag} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReportHeader({ report }: { report: Report }) {
  const c = report.classification;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <Badge kind={c.isBloodReport ? 'high' : 'info'}>{c.isBloodReport ? 'Blood report' : c.category}</Badge>
      <b>{c.label}</b>
      <span className="muted">· confidence {Math.round(c.confidence * 100)}%</span>
      {c.panels?.length > 1 && <span className="muted">· panels: {c.panels.join(', ')}</span>}
    </div>
  );
}

export function ReportList({ reports, onDelete, canDelete }: { reports: Report[]; onDelete?: (r: Report) => void; canDelete?: (r: Report) => boolean }) {
  const [open, setOpen] = useState<Report | null>(null);
  const [err, setErr] = useState('');
  return (
    <>
      {reports.map((r) => (
        <div className="cc-file-row" key={r.id}>
          <div className="cc-file-ico">{reportIcon(r)}</div>
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <div style={{ fontWeight: 650 }}><Badge kind={r.classification.isBloodReport ? 'high' : 'info'}>{r.classification.isBloodReport ? 'Blood' : r.classification.category}</Badge> {r.classification.label}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>
              {r.fileName} · {fmtDate(r.createdAt)} · {r.parameterCount} values
              {r.abnormalCount > 0 && <> · <span style={{ color: 'var(--cc-high)', fontWeight: 600 }}>{r.abnormalCount} out of range</span></>}
            </div>
          </div>
          <button className="cc-btn ghost sm" onClick={() => setOpen(r)}><Eye size={14} />View data</button>
          {onDelete && (!canDelete || canDelete(r)) && (
            <button className="cc-btn danger sm" aria-label="Delete report" onClick={() => onDelete(r)}><Trash2 size={14} /></button>
          )}
        </div>
      ))}
      {open && (
        <Modal title={open.fileName} onClose={() => { setOpen(null); setErr(''); }} wide>
          <ReportHeader report={open} />
          <div className="muted" style={{ fontSize: 12.5, margin: '6px 0 14px' }}>
            Uploaded {fmtDateTime(open.createdAt)} by {open.uploadedByRole} · text read with {open.ocrEngine || 'OCR'}
            {open.pagesProcessed ? ` · ${open.pagesProcessed} page(s)` : ''}
            {open.classification.matchedKeywords?.length ? ` · matched: ${open.classification.matchedKeywords.join(', ')}` : ''}
          </div>
          {err && <div className="cc-error">{err}</div>}
          <GroupedData report={open} />
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            {open.hasFile && <button className="cc-btn ghost sm" onClick={() => openReportFile(open.id).catch((e) => setErr(e.message))}><FileText size={14} />Open original file</button>}
          </div>
          {open.rawTextPreview && (
            <details style={{ marginTop: 14 }}>
              <summary className="cc-label" style={{ cursor: 'pointer' }}>Recognised text (OCR output)</summary>
              <pre className="raw" style={{ marginTop: 8 }}>{open.rawTextPreview}</pre>
            </details>
          )}
        </Modal>
      )}
    </>
  );
}
