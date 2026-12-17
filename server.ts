import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PYTHON_HOST = '127.0.0.1';
// Use 8010 by default because AI Studio control-plane-api occupies port 8000
const PYTHON_PORT = Number(process.env.PYTHON_PORT || 8010);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let pythonProcess: ChildProcess | null = null;
let isShuttingDown = false;
let pythonReady = false;
let pythonBootError: string | null = null;
let pythonBootPhase: 'checking' | 'installing' | 'starting' | 'ready' | 'error' = 'checking';

function getVenvPythonPath(): string {
  return path.join(__dirname, 'backend', '.venv', 'bin', 'python');
}

function execAsync(
  cmd: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { ...options, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(`${cmd} ${args.join(' ')} failed: ${stderr || err.message}`));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function canImportMlStack(pythonBin: string): Promise<boolean> {
  try {
    await execAsync(pythonBin, [
      '-c',
      'import fastapi, uvicorn, multipart, pandas, numpy, sklearn, xgboost',
    ]);
    return true;
  } catch {
    return false;
  }
}

async function resolveUvBinary(): Promise<string> {
  const candidates = [
    '/root/.local/bin/uv',
    '/tmp/uv-bin/uv',
    path.join(process.env.HOME || '/root', '.local', 'bin', 'uv'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  try {
    const { stdout } = await execAsync('which', ['uv']);
    const resolved = stdout.trim();
    if (resolved) return resolved;
  } catch {
    // Fall back to installing uv in /tmp/uv-bin
  }

  await execAsync('sh', [
    '-c',
    'curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/tmp/uv-bin sh',
  ]);
  return '/tmp/uv-bin/uv';
}

async function ensurePythonEnvironment(): Promise<string> {
  const venvPython = getVenvPythonPath();
  if (fs.existsSync(venvPython) && (await canImportMlStack(venvPython))) {
    return venvPython;
  }

  // Also check system python3 in case packages were installed globally
  if (await canImportMlStack('python3')) {
    return 'python3';
  }

  pythonBootPhase = 'installing';
  console.log('[gateway] Bootstrapping Python ML virtual environment (FastAPI + Pandas + Scikit-learn + XGBoost)...');

  const uvBin = await resolveUvBinary();
  const backendDir = path.join(__dirname, 'backend');
  const venvDir = path.join(backendDir, '.venv');
  const reqFile = path.join(backendDir, 'requirements.txt');

  if (!fs.existsSync(venvPython)) {
    await execAsync(uvBin, ['venv', venvDir, '--python', 'python3'], { cwd: backendDir });
  }

  await execAsync(
    uvBin,
    ['pip', 'install', '--python', venvPython, '-r', reqFile],
    { cwd: backendDir },
  );

  if (!(await canImportMlStack(venvPython))) {
    throw new Error('Python ML dependencies installed but failed verification import.');
  }

  return venvPython;
}

function isPythonAlive(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: PYTHON_HOST,
        port: PYTHON_PORT,
        path: '/api/health',
        timeout: 1200,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(false);
            return;
          }
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
            resolve(body?.status === 'ok' && body?.backend === 'fastapi');
          } catch {
            resolve(false);
          }
        });
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForPythonReady(maxAttempts = 60): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    if (await isPythonAlive()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function startPythonBackend(): Promise<void> {
  if (await isPythonAlive()) {
    pythonReady = true;
    pythonBootPhase = 'ready';
    console.log(`[gateway] Python FastAPI backend already active on ${PYTHON_HOST}:${PYTHON_PORT}`);
    return;
  }

  const pythonBin = await ensurePythonEnvironment();
  pythonBootPhase = 'starting';
  const backendDir = path.join(__dirname, 'backend');

  pythonProcess = spawn(
    pythonBin,
    [
      '-m',
      'uvicorn',
      'app.main:app',
      '--host',
      PYTHON_HOST,
      '--port',
      String(PYTHON_PORT),
    ],
    {
      cwd: backendDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    },
  );

  pythonProcess.stdout?.on('data', (chunk: Buffer) => {
    process.stdout.write(`[fastapi] ${chunk.toString()}`);
  });

  pythonProcess.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(`[fastapi] ${chunk.toString()}`);
  });

  pythonProcess.on('exit', (code, signal) => {
    pythonReady = false;
    if (!isShuttingDown) {
      pythonBootPhase = 'error';
      pythonBootError = `Python FastAPI exited unexpectedly (code=${code}, signal=${signal})`;
      console.error(`[fastapi] ${pythonBootError}`);
    }
    pythonProcess = null;
  });

  const alive = await waitForPythonReady();
  if (alive) {
    pythonReady = true;
    pythonBootPhase = 'ready';
    pythonBootError = null;
    console.log(`[gateway] Python FastAPI ready on ${PYTHON_HOST}:${PYTHON_PORT}`);
  } else {
    pythonBootPhase = 'error';
    pythonBootError = 'Python FastAPI backend did not respond within startup timeout.';
    console.error(`[gateway] ${pythonBootError}`);
  }
}

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'upgrade',
  'authorization',
  'cookie',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
]);

function buildForwardedHeaders(req: Request): http.OutgoingHttpHeaders {
  const clean: http.OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase()) && value !== undefined) {
      clean[key] = value;
    }
  }
  clean.host = `${PYTHON_HOST}:${PYTHON_PORT}`;
  return clean;
}

function buildCleanResponseHeaders(
  headers: http.IncomingHttpHeaders,
): http.OutgoingHttpHeaders {
  const clean: http.OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase()) && value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

function proxyApiRequest(req: Request, res: Response): void {
  if (!pythonReady) {
    if (req.path === '/health') {
      res.status(200).json({
        status: pythonBootPhase === 'error' ? 'error' : 'initializing',
        phase: pythonBootPhase,
        backend: 'fastapi',
        hasDataset: false,
        detail: pythonBootError || 'Python ML backend is initializing...',
      });
      return;
    }
    res.status(503).json({
      detail:
        pythonBootError ||
        'Python ML backend is still initializing. Please retry in a few seconds.',
      phase: pythonBootPhase,
    });
    return;
  }

  req.setTimeout(300_000);
  res.setTimeout(300_000);

  const isUploadRoute = req.originalUrl.startsWith('/api/dataset/upload');
  const startedAt = Date.now();

  const targetReq = http.request(
    {
      host: PYTHON_HOST,
      port: PYTHON_PORT,
      path: req.originalUrl,
      method: req.method,
      headers: buildForwardedHeaders(req),
      timeout: 300_000,
    },
    (targetRes) => {
      const statusCode = targetRes.statusCode || 502;
      const responseHeaders = buildCleanResponseHeaders(targetRes.headers);

      if (isUploadRoute) {
        console.log(
          `[gateway] ${req.method} ${req.originalUrl} -> ${statusCode} (${String(targetRes.headers['content-type'] || 'unknown')}) in ${Date.now() - startedAt}ms`,
        );
      }

      res.writeHead(statusCode, responseHeaders);

      targetRes.on('error', (streamErr) => {
        console.error('[gateway] Upstream response stream error:', streamErr);
        if (!res.destroyed) {
          res.destroy(streamErr);
        }
      });

      targetRes.pipe(res, { end: true });
    },
  );

  targetReq.on('timeout', () => {
    targetReq.destroy(new Error('Upstream Python FastAPI request timed out.'));
  });

  targetReq.on('error', (err) => {
    console.error(`[gateway] Proxy error for ${req.method} ${req.originalUrl}:`, err.message);
    if (!res.headersSent) {
      res.status(502).json({
        detail: `Python FastAPI communication error: ${err.message}`,
      });
    } else if (!res.destroyed) {
      res.destroy(err);
    }
  });

  req.on('aborted', () => {
    targetReq.destroy();
  });

  req.on('error', (reqErr) => {
    console.error('[gateway] Incoming request stream error:', reqErr.message);
    targetReq.destroy(reqErr);
  });

  req.pipe(targetReq, { end: true });
}

async function bootstrap(): Promise<void> {
  const app = express();

  // Stream /api/* directly to Python FastAPI without body buffering
  app.use('/api', proxyApiRequest);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[gateway] Hotel Demand Intelligence listening on http://0.0.0.0:${PORT}`);
  });

  // Start Python FastAPI immediately in the background so port 3000 is available right away
  startPythonBackend().catch((err) => {
    pythonBootPhase = 'error';
    pythonBootError = err instanceof Error ? err.message : String(err);
    console.error('[gateway] Failed to initialize Python FastAPI backend:', err);
  });

  const shutdown = () => {
    isShuttingDown = true;
    server.close();
    if (pythonProcess) {
      pythonProcess.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[gateway] Fatal startup error:', err);
  if (pythonProcess) {
    pythonProcess.kill('SIGTERM');
  }
  process.exit(1);
});
