import type { CommandExecutor } from './extension';

/**
 * Executes commands via GitHub Actions workflow_dispatch.
 *
 * Flow:
 *  1. POST workflow_dispatch with the command as an input.
 *  2. Poll for the triggered run to complete.
 *  3. Download the output artifact.
 */
export class GitHubExecutor implements CommandExecutor {
  private readonly api: string;
  private readonly headers: Record<string, string>;

  constructor(
    private owner: string,
    private repo: string,
    private token: string,
    private workflowFile: string = 'command-runner.yml',
  ) {
    this.api = `https://api.github.com/repos/${owner}/${repo}`;
    this.headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  async run(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    // 1. Remember the latest run id BEFORE dispatching so we can find the new one
    const beforeRuns = await this.listRuns(1);
    const lastRunId = beforeRuns.length > 0 ? beforeRuns[0].id : 0;

    // 2. Dispatch
    await this.dispatch(command);

    // 3. Wait for new run to appear
    const run = await this.waitForNewRun(lastRunId);

    // 4. Wait for it to complete
    await this.waitForCompletion(run.id);

    // 5. Grab the output artifact
    return this.downloadOutput(run.id);
  }

  // ---- GitHub API helpers ----

  private async dispatch(command: string): Promise<void> {
    const url = `${this.api}/actions/workflows/${this.workflowFile}/dispatches`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: 'main',
        inputs: { command },
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to dispatch workflow (${res.status}): ${body}`);
    }
  }

  private async listRuns(perPage = 5): Promise<{ id: number; status: string; conclusion: string | null }[]> {
    const url = `${this.api}/actions/workflows/${this.workflowFile}/runs?per_page=${perPage}`;
    const res = await fetch(url, { headers: this.headers });
    if (!res.ok) { throw new Error(`Failed to list runs (${res.status})`); }
    const json: any = await res.json();
    return json.workflow_runs.map((r: any) => ({ id: r.id, status: r.status, conclusion: r.conclusion }));
  }

  private async waitForNewRun(afterId: number, timeoutMs = 60_000): Promise<{ id: number }> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const runs = await this.listRuns(5);
      const newer = runs.find(r => r.id > afterId);
      if (newer) { return newer; }
      await sleep(3000);
    }
    throw new Error('Timed out waiting for workflow run to appear.');
  }

  private async waitForCompletion(runId: number, timeoutMs = 300_000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const url = `${this.api}/actions/runs/${runId}`;
      const res = await fetch(url, { headers: this.headers });
      if (!res.ok) { throw new Error(`Failed to check run ${runId} (${res.status})`); }
      const json: any = await res.json();
      if (json.status === 'completed') { return; }
      await sleep(5000);
    }
    throw new Error('Timed out waiting for workflow run to complete.');
  }

  private async downloadOutput(runId: number): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    // List artifacts for this run
    const artUrl = `${this.api}/actions/runs/${runId}/artifacts`;
    const artRes = await fetch(artUrl, { headers: this.headers });
    if (!artRes.ok) { throw new Error(`Failed to list artifacts (${artRes.status})`); }
    const artJson: any = await artRes.json();

    const artifact = artJson.artifacts.find((a: any) => a.name === 'command-output');
    if (!artifact) {
      // Fallback: just report the run concluded
      const runUrl = `${this.api}/actions/runs/${runId}`;
      const runRes = await fetch(runUrl, { headers: this.headers });
      const runJson: any = await runRes.json();
      return {
        stdout: `(No artifact found. Run conclusion: ${runJson.conclusion})`,
        stderr: '',
        exitCode: runJson.conclusion === 'success' ? 0 : 1,
      };
    }

    // Download the zip artifact
    const dlUrl = `${this.api}/actions/artifacts/${artifact.id}/zip`;
    const dlRes = await fetch(dlUrl, { headers: this.headers, redirect: 'follow' });
    if (!dlRes.ok) { throw new Error(`Failed to download artifact (${dlRes.status})`); }

    // The artifact is a zip containing output.json
    // In web context we can't use Node unzip — parse the zip manually or rely on
    // the server returning a single small JSON.
    // GitHub redirects to a presigned URL that returns application/zip.
    // We'll attempt to read output.json from it using a minimal zip parser.
    const buf = await dlRes.arrayBuffer();
    const text = await extractFirstFileFromZip(buf);

    try {
      return JSON.parse(text);
    } catch {
      return { stdout: text, stderr: '', exitCode: 0 };
    }
  }
}

// ---------------------------------------------------------------------------
// Tiny helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Minimal zip extractor — finds the first local file header and reads
 * uncompressed data.  Works for the single-file, STORE-compressed zips that
 * GitHub Actions produces for small artifacts.
 */
async function extractFirstFileFromZip(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  // Local file header signature = 0x04034b50
  if (view.getUint32(0, true) !== 0x04034b50) {
    // Not a zip or corrupted — return raw text
    return new TextDecoder().decode(buffer);
  }
  const compressionMethod = view.getUint16(8, true);
  const compressedSize = view.getUint32(18, true);
  const fnameLen = view.getUint16(26, true);
  const extraLen = view.getUint16(28, true);
  const dataOffset = 30 + fnameLen + extraLen;

  if (compressionMethod === 0) {
    // STORE — just slice
    const raw = buffer.slice(dataOffset, dataOffset + compressedSize);
    return new TextDecoder().decode(raw);
  }

  // DEFLATE — use DecompressionStream (available in modern browsers)
  if (typeof DecompressionStream !== 'undefined') {
    const compressed = buffer.slice(dataOffset, dataOffset + compressedSize);
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(new Uint8Array(compressed));
    writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) { break; }
      chunks.push(value);
    }
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) { result.set(c, offset); offset += c.length; }
    return new TextDecoder().decode(result);
  }

  return '(Unable to decompress artifact in this environment)';
}
