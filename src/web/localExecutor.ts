import type { CommandExecutor } from './extension';

/**
 * Executes commands by POSTing to a local HTTP server.
 * Useful for desktop testing and local dev without GitHub Actions.
 */
export class LocalExecutor implements CommandExecutor {
  constructor(private baseUrl: string) {}

  async run(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    const url = `${this.baseUrl}/exec`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Local executor error (${res.status}): ${text}`);
    }

    const json: any = await res.json();
    return {
      stdout: json.stdout ?? '',
      stderr: json.stderr ?? '',
      exitCode: typeof json.exitCode === 'number' ? json.exitCode : 0,
    };
  }
}
