import * as vscode from 'vscode';
import { GitHubExecutor } from './githubExecutor';
import { LocalExecutor } from './localExecutor';

export interface CommandExecutor {
  run(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }>;
  dispose?(): void;
}

let panel: vscode.WebviewPanel | undefined;

export function activate(context: vscode.ExtensionContext) {
  // ---------- Open the Command Bridge webview ----------
  context.subscriptions.push(
    vscode.commands.registerCommand('commandBridge.open', () => {
      if (panel) {
        panel.reveal(vscode.ViewColumn.Beside);
        return;
      }
      panel = createPanel(context);
    })
  );

  // ---------- Run a command directly (for Copilot / other extensions) ----------
  context.subscriptions.push(
    vscode.commands.registerCommand('commandBridge.run', async (cmd?: string) => {
      if (!cmd) {
        cmd = await vscode.window.showInputBox({
          prompt: 'Enter command to execute remotely',
          placeHolder: 'e.g. npm test',
        });
      }
      if (!cmd) { return; }

      // Make sure the panel is open so the user can see output
      if (!panel) { panel = createPanel(context); }

      panel.webview.postMessage({ type: 'commandStart', command: cmd });

      try {
        const executor = getExecutor();
        const result = await executor.run(cmd);
        panel.webview.postMessage({ type: 'commandResult', ...result, command: cmd });

        // Return result so Copilot / calling extension can consume it
        return result;
      } catch (err: any) {
        const msg = err?.message ?? String(err);
        panel.webview.postMessage({ type: 'commandError', error: msg, command: cmd });
        vscode.window.showErrorMessage(`Command Bridge: ${msg}`);
        return { stdout: '', stderr: msg, exitCode: 1 };
      }
    })
  );

  // ---------- Configure connection ----------
  context.subscriptions.push(
    vscode.commands.registerCommand('commandBridge.configure', async () => {
      const cfg = vscode.workspace.getConfiguration('commandBridge');
      const executor = await vscode.window.showQuickPick(['github', 'local'], {
        placeHolder: 'Select executor backend',
      });
      if (!executor) { return; }
      await cfg.update('executor', executor, vscode.ConfigurationTarget.Global);

      if (executor === 'github') {
        const owner = await vscode.window.showInputBox({ prompt: 'GitHub owner (user or org)', value: cfg.get('github.owner') || '' });
        if (owner) { await cfg.update('github.owner', owner, vscode.ConfigurationTarget.Global); }
        const repo = await vscode.window.showInputBox({ prompt: 'GitHub repo name', value: cfg.get('github.repo') || '' });
        if (repo) { await cfg.update('github.repo', repo, vscode.ConfigurationTarget.Global); }
        const token = await vscode.window.showInputBox({ prompt: 'GitHub PAT (repo + actions scope)', password: true });
        if (token) { await cfg.update('github.token', token, vscode.ConfigurationTarget.Global); }
      } else {
        const url = await vscode.window.showInputBox({ prompt: 'Local server URL', value: cfg.get('local.url') || 'http://localhost:7890' });
        if (url) { await cfg.update('local.url', url, vscode.ConfigurationTarget.Global); }
      }

      vscode.window.showInformationMessage(`Command Bridge configured for ${executor}`);
    })
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getExecutor(): CommandExecutor {
  const cfg = vscode.workspace.getConfiguration('commandBridge');
  const type = cfg.get<string>('executor', 'github');

  if (type === 'local') {
    const url = cfg.get<string>('local.url', 'http://localhost:7890');
    return new LocalExecutor(url);
  }

  const owner = cfg.get<string>('github.owner', '');
  const repo = cfg.get<string>('github.repo', '');
  const token = cfg.get<string>('github.token', '');
  const workflowFile = cfg.get<string>('github.workflowFile', 'command-runner.yml');

  if (!owner || !repo || !token) {
    throw new Error('GitHub executor not configured. Run "Command Bridge: Configure Connection" first.');
  }
  return new GitHubExecutor(owner, repo, token, workflowFile);
}

function createPanel(context: vscode.ExtensionContext): vscode.WebviewPanel {
  const p = vscode.window.createWebviewPanel(
    'commandBridge',
    'Command Bridge',
    vscode.ViewColumn.Beside,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview')],
    }
  );

  p.webview.html = getWebviewHtml(p.webview, context.extensionUri);

  // Handle messages from the webview
  p.webview.onDidReceiveMessage(
    async (msg: any) => {
      if (msg.type === 'runCommand') {
        // Delegate to the registered command so logic is in one place
        await vscode.commands.executeCommand('commandBridge.run', msg.command);
      }
    },
    undefined,
    context.subscriptions
  );

  p.onDidDispose(() => { panel = undefined; }, null, context.subscriptions);

  return p;
}

function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'main.js')
  );
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'style.css')
  );
  const nonce = getNonce();

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Command Bridge</title>
</head>
<body>
  <div id="app">
    <div id="output"></div>
    <div id="input-row">
      <span class="prompt">$</span>
      <input id="cmd" type="text" placeholder="Type a command…" autofocus />
    </div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

export function deactivate() {
  panel?.dispose();
}
