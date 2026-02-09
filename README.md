# Command Bridge — VS Code Extension

> **Run terminal commands from VS Code Web (iPad, browser, Codespaces) by routing them through GitHub Actions — and get the output right back in the editor.**

## The Problem

When you use VS Code in a browser (vscode.dev, github.dev, iPad), Copilot and extensions **can't access the terminal**. You have to copy-paste commands manually, which is painful.

## The Solution

**Command Bridge** is a VS Code web extension that:

1. Gives you a **terminal-like webview** inside the editor.
2. Sends commands to a **remote executor** (GitHub Actions or a local HTTP server).
3. Returns `stdout`, `stderr`, and `exitCode` back to the webview **and** to any calling extension (like Copilot).
4. Works in **all environments**: browser, desktop, Codespaces, vscode.dev, github.dev.

---

## Quick Start

### 1. Install dependencies & build

```bash
npm install
npm run compile
```

### 2. Set up your executor

#### Option A — GitHub Actions (recommended for iPad / web)

1. **Copy the workflow** to your target repo:

   Copy `.github/workflows/command-runner.yml` from this project into the repo where you want commands to run.

2. **Create a GitHub Personal Access Token (classic)** with scopes: `repo`, `workflow`.

3. **Configure the extension** — open the Command Palette and run:
   ```
   Command Bridge: Configure Connection
   ```
   Select `github`, then enter your owner, repo, and token.

#### Option B — Local server (for desktop development / testing)

```bash
cd mock-server
npm install
npm start
```

Then configure the extension to use `local` with URL `http://localhost:7890`.

### 3. Use it

- **Command Palette** → `Command Bridge: Open Terminal` — opens the webview.
- **Command Palette** → `Command Bridge: Run Command` — runs a single command and returns the result.
- Type commands directly in the webview input field.

---

## How It Works

```
┌─────────────────────────────────────────────┐
│  VS Code (Web or Desktop)                   │
│                                             │
│  ┌─────────────┐    ┌────────────────────┐  │
│  │  Webview UI  │◄──►│  Extension Host    │  │
│  │  (terminal)  │    │  (message bus)     │  │
│  └─────────────┘    └────────┬───────────┘  │
│                              │              │
└──────────────────────────────┼──────────────┘
                               │ fetch()
                    ┌──────────▼──────────┐
                    │   Executor Backend   │
                    │                      │
                    │  • GitHub Actions    │
                    │    (workflow_dispatch)│
                    │                      │
                    │  • Local HTTP Server │
                    │    (mock-server/)     │
                    └──────────────────────┘
```

### GitHub Actions flow

1. Extension calls `POST /repos/{owner}/{repo}/actions/workflows/{file}/dispatches` with your command.
2. Workflow runs on `ubuntu-latest`, executes the command, captures output to `output.json`.
3. Output is uploaded as a GitHub Actions artifact (`command-output`).
4. Extension polls for completion, downloads the artifact zip, extracts `output.json`.
5. Result (`stdout`, `stderr`, `exitCode`) is displayed in the webview and returned to the caller.

---

## Extension Settings

| Setting                           | Default                | Description                              |
| --------------------------------- | ---------------------- | ---------------------------------------- |
| `commandBridge.executor`          | `"github"`             | Backend: `github` or `local`             |
| `commandBridge.github.owner`      | `""`                   | GitHub repo owner                        |
| `commandBridge.github.repo`       | `""`                   | GitHub repo name                         |
| `commandBridge.github.token`      | `""`                   | GitHub PAT (repo + workflow scope)       |
| `commandBridge.github.workflowFile` | `"command-runner.yml"` | Workflow filename                        |
| `commandBridge.local.url`         | `"http://localhost:7890"` | Local server URL                      |

---

## Commands

| Command                            | Description                                    |
| ---------------------------------- | ---------------------------------------------- |
| `Command Bridge: Open Terminal`    | Opens the Command Bridge webview panel          |
| `Command Bridge: Run Command`     | Prompts for (or accepts) a command and runs it  |
| `Command Bridge: Configure Connection` | Interactive setup wizard for executor backend |

---

## For Copilot / Extension Authors

Other extensions can call Command Bridge programmatically:

```typescript
const result = await vscode.commands.executeCommand('commandBridge.run', 'npm test');
// result = { stdout: "...", stderr: "...", exitCode: 0 }
```

This means Copilot (or any agent) can execute commands and read the output, even in web environments where the terminal API is unavailable.

---

## Development

```bash
# Watch mode (auto-rebuild on save)
npm run watch

# Press F5 to launch the Extension Development Host
# Or use "Run Web Extension" launch config for browser testing
```

### Project structure

```
├── .github/workflows/command-runner.yml   # Copy to your target repo
├── .vscode/launch.json                    # Debug configs
├── src/
│   ├── web/
│   │   ├── extension.ts                   # Extension entry point
│   │   ├── githubExecutor.ts              # GitHub Actions executor
│   │   └── localExecutor.ts               # Local HTTP executor
│   └── webview/
│       ├── main.js                        # Webview client script
│       └── style.css                      # Webview styles
├── mock-server/
│   ├── index.js                           # Express mock server
│   └── package.json
├── esbuild.js                             # Build script
├── package.json
└── tsconfig.json
```

---

## Security Notes

- **GitHub token**: Stored in VS Code settings. For production use, consider using VS Code's `SecretStorage` API instead.
- **Local server**: The mock server executes arbitrary commands — **never** expose it to a network. Local development only.
- **Workflow permissions**: The GitHub Actions workflow has minimal permissions (`contents: read`, `actions: write`).

---

## License

MIT
