/**
 * Command Bridge — Local Mock Server
 *
 * Runs commands locally and returns { stdout, stderr, exitCode } as JSON.
 * For DEVELOPMENT / TESTING only — never expose this to the internet!
 *
 * Usage:
 *   cd mock-server && npm install && npm start
 */
const express = require('express');
const cors = require('cors');
const { exec } = require('child_process');

const PORT = process.env.PORT || 7890;
const app = express();

app.use(cors());
app.use(express.json());

app.post('/exec', (req, res) => {
  const { command } = req.body;
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ error: 'Missing "command" in request body.' });
  }

  console.log(`[exec] ${command}`);

  exec(command, { timeout: 60_000, maxBuffer: 5 * 1024 * 1024 }, (err, stdout, stderr) => {
    const exitCode = err ? (err.code ?? 1) : 0;
    res.json({ stdout: stdout || '', stderr: stderr || '', exitCode });
  });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`🔌 Command Bridge mock server listening on http://localhost:${PORT}`);
  console.log('   POST /exec  { "command": "echo hello" }');
  console.log('   GET  /health');
});
