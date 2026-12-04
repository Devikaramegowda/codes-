/**
 * AI explanations (Groq) — reuses the project's existing secure gateway
 * (src/server/groqGateway.ts: rate limiting, size limits, timeouts, mock /
 * fallback mode). The TypeScript file is transpiled in memory at start-up so
 * there is one source of truth and no extra build step.
 *
 * Without GROQ_API_KEY the gateway answers in "fallback" mode, so the
 * Patient Report page still works offline.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '..', 'src', 'server', 'groqGateway.ts');

let handlerPromise = null;

async function loadHandler() {
  const ts = (await import('typescript')).default;
  const code = fs.readFileSync(SRC, 'utf8');
  const out = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = await import('data:text/javascript;base64,' + Buffer.from(out).toString('base64'));
  return mod.handleGroqExplanationRequest;
}

/** Express handler for POST /api/groq/explain (must be mounted BEFORE express.json). */
export async function groqExplainRoute(req, res) {
  try {
    handlerPromise ||= loadHandler();
    const handle = await handlerPromise;
    await handle(req, res, {
      apiKey: process.env.GROQ_API_KEY || '',
      model: process.env.GROQ_MODEL,
      baseUrl: process.env.GROQ_BASE_URL,
      mockMode: process.env.GROQ_MOCK_MODE === 'true',
    });
  } catch (err) {
    console.error('[groq] gateway failed to load:', err);
    handlerPromise = null;
    if (!res.headersSent) res.status(503).json({ success: false, error: 'AI_UNAVAILABLE', message: 'AI explanations are unavailable right now.' });
  }
}
