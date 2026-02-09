/* Command Bridge — Webview main script */
(function () {
  // @ts-ignore
  const vscode = acquireVsCodeApi();

  const output = document.getElementById('output');
  const input = document.getElementById('cmd');

  // ---- Send command on Enter ----
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const cmd = input.value.trim();
      if (!cmd) return;
      appendLine(`<span class="prompt">$</span> ${escapeHtml(cmd)}`, 'cmd-line');
      vscode.postMessage({ type: 'runCommand', command: cmd });
      input.value = '';
    }
  });

  // ---- Receive messages from extension ----
  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'commandStart':
        appendLine(`⏳ Running: ${escapeHtml(msg.command)}`, 'info');
        break;

      case 'commandResult':
        if (msg.stdout) appendLine(escapeHtml(msg.stdout), 'stdout');
        if (msg.stderr) appendLine(escapeHtml(msg.stderr), 'stderr');
        appendLine(
          `✅ Exit code: ${msg.exitCode}`,
          msg.exitCode === 0 ? 'success' : 'error'
        );
        break;

      case 'commandError':
        appendLine(`❌ Error: ${escapeHtml(msg.error)}`, 'error');
        break;
    }
    scrollToBottom();
  });

  // ---- Helpers ----
  function appendLine(html, cls) {
    const div = document.createElement('div');
    div.className = `line ${cls || ''}`;
    div.innerHTML = html;
    output.appendChild(div);
    scrollToBottom();
  }

  function scrollToBottom() {
    output.scrollTop = output.scrollHeight;
  }

  function escapeHtml(text) {
    const el = document.createElement('span');
    el.textContent = text;
    return el.innerHTML;
  }

  // Welcome message
  appendLine('🔌 <strong>Command Bridge</strong> — type a command below to execute remotely.', 'info');
  appendLine('Run <code>Command Bridge: Configure Connection</code> from the Command Palette to set up your executor.', 'info');
})();
