<!-- Command Bridge extension workspace -->
- This is a VS Code Web Extension (runs in browser + desktop).
- The `browser` and `main` entry point is `dist/web/extension.js`.
- Source lives in `src/web/` (TypeScript) and `src/webview/` (HTML/JS/CSS).
- Build with `npm run compile`; watch with `npm run watch`.
- The extension registers three commands: `commandBridge.open`, `commandBridge.run`, `commandBridge.configure`.
- Two executor backends: GitHub Actions (`githubExecutor.ts`) and Local HTTP (`localExecutor.ts`).
- The GitHub Actions workflow is in `.github/workflows/command-runner.yml` — copy it to the target repo.
- A mock local server lives in `mock-server/` for testing without GitHub.
