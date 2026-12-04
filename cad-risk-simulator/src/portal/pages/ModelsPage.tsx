/**
 * Shows the Kaggle datasets, the trained models' test metrics and weights,
 * and a "what-if" calculator the doctor can use during consultation.
 */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Badge, Card, Loading, Stat } from '../components/ui';
import { featureLabel } from '../components/RiskPanel';

interface ModelInfo {
  name: string; description: string; features: string[]; coef: number[]; intercept: number; medians: Record<string, number>; rows: number;
  metrics: { auc: number; accuracy: number; sensitivity: number; precision: number; threshold: number; n_train: number; n_test: number; positive_rate: number };
  featureStats: Record<string, { mean: number; min: number; max: number }>;
}
interface Dataset { name: string; header: string[]; total: number; offset: number; rows: string[][] }

export function ModelsPage() {
  const [models, setModels] = useState<{ framingham: ModelInfo; uci: ModelInfo } | null>(null);
  const [which, setWhich] = useState<'framingham' | 'uci'>('framingham');
  const [ds, setDs] = useState<Dataset | null>(null);
  const [offset, setOffset] = useState(0);
  const [input, setInput] = useState<Record<string, string>>({});
  const [pred, setPred] = useState<{ probability: number; imputed: string[] } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => { api<{ framingham: ModelInfo; uci: ModelInfo }>('/ml/models').then(setModels).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { api<Dataset>(`/ml/dataset/${which}?offset=${offset}&limit=25`).then(setDs).catch((e) => setErr(e.message)); }, [which, offset]);
  useEffect(() => { setInput({}); setPred(null); setOffset(0); }, [which]);

  if (err) return <div className="cc-error">{err}</div>;
  if (!models) return <Loading />;
  const m = models[which];
  const maxCoef = Math.max(...m.coef.map(Math.abs));

  const predict = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, number> = {};
    for (const [k, v] of Object.entries(input)) if (v !== '') body[k] = Number(v);
    setPred(await api('/ml/predict', { body: { model: which, input: body } }));
  };

  return (
    <>
      <div className="cc-seg">
        <button className={which === 'framingham' ? 'active' : ''} onClick={() => setWhich('framingham')}>Framingham (10-year CHD)</button>
        <button className={which === 'uci' ? 'active' : ''} onClick={() => setWhich('uci')}>UCI Cleveland (CAD presence)</button>
      </div>
      <div className="cc-info">{m.description}</div>
      <div className="cc-cols c4">
        <Stat label="Rows in dataset" value={m.rows.toLocaleString('en-IN')} detail={`${Math.round(m.metrics.positive_rate * 100)}% positive cases`} />
        <Stat label="ROC-AUC (test set)" value={m.metrics.auc} detail={`${m.metrics.n_test} held-out people`} />
        <Stat label="Sensitivity" value={`${Math.round(m.metrics.sensitivity * 100)}%`} detail={`threshold ${m.metrics.threshold}`} />
        <Stat label="Accuracy" value={`${Math.round(m.metrics.accuracy * 100)}%`} detail={`precision ${Math.round(m.metrics.precision * 100)}%`} />
      </div>
      <div className="cc-cols c2" style={{ alignItems: 'start' }}>
        <Card title="Feature weights" sub="Standardised logistic-regression coefficients (+ raises risk)">
          {m.features.map((f, i) => (
            <div key={f} style={{ display: 'grid', gridTemplateColumns: '170px 1fr 54px', gap: 10, alignItems: 'center', padding: '5px 0' }}>
              <span style={{ fontSize: 13 }}>{featureLabel(f)}</span>
              <div style={{ position: 'relative', height: 10, background: 'var(--cc-sunken)', borderRadius: 4 }}>
                <span style={{ position: 'absolute', top: 0, bottom: 0, left: m.coef[i] >= 0 ? '50%' : `${50 - (Math.abs(m.coef[i]) / maxCoef) * 50}%`, width: `${(Math.abs(m.coef[i]) / maxCoef) * 50}%`, background: m.coef[i] >= 0 ? 'var(--cc-high)' : 'var(--cc-low)', borderRadius: 4 }} />
                <span style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: 'var(--cc-line-2)' }} />
              </div>
              <span className="mono" style={{ fontSize: 12, textAlign: 'right' }}>{m.coef[i] > 0 ? '+' : ''}{m.coef[i].toFixed(2)}</span>
            </div>
          ))}
        </Card>
        <Card title="What-if calculator" sub="Leave a box empty to use the dataset median">
          <form onSubmit={predict}>
            <div className="cc-grid-3">
              {m.features.map((f) => (
                <div className="cc-field" key={f}>
                  <label>{featureLabel(f)}</label>
                  <input type="number" step="any" placeholder={String(m.medians[f])} value={input[f] ?? ''} onChange={(e) => setInput({ ...input, [f]: e.target.value })} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button className="cc-btn">Predict</button>
              {pred && <span><b className="mono" style={{ fontSize: 20 }}>{pred.probability}%</b> <span className="muted">{which === 'framingham' ? '10-year CHD probability' : 'probability of CAD'}</span></span>}
            </div>
            {pred && pred.imputed.length > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>Median used for: {pred.imputed.map(featureLabel).join(', ')}</p>}
          </form>
        </Card>
      </div>
      <Card title={`Dataset: ${ds?.name ?? ''}`} sub={ds ? `Rows ${ds.offset + 1}–${ds.offset + ds.rows.length} of ${ds.total.toLocaleString('en-IN')} · real values from Kaggle` : ''}
        actions={<><button className="cc-btn ghost sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button><button className="cc-btn ghost sm" disabled={!ds || offset + 25 >= ds.total} onClick={() => setOffset(offset + 25)}>Next</button></>}
        bodyClass="cc-table-wrap">
        {ds ? (
          <table className="cc-table">
            <thead><tr><th>#</th>{ds.header.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {ds.rows.map((r, i) => (
                <tr key={i}><td className="muted">{ds.offset + i + 1}</td>{r.map((c, j) => <td key={j} className="num">{c === 'NA' || c === '' ? <span className="muted">NA</span> : c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        ) : <Loading />}
      </Card>
      {which === 'uci' && <p className="muted" style={{ fontSize: 12.5 }}><Badge kind="info">Note</Badge> In the Kaggle copy of this dataset, <code>target = 1</code> is the healthy group (higher max heart rate, less ST depression). The training script checks this and uses <code>disease = target == 0</code>.</p>}
    </>
  );
}
