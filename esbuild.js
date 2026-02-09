// @ts-check
const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

const isWatch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const webExtensionConfig = {
  entryPoints: ['./src/web/extension.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  outfile: './dist/web/extension.js',
  external: ['vscode'],
  sourcemap: true,
  minify: !isWatch,
  define: {
    'process.env.NODE_ENV': isWatch ? '"development"' : '"production"',
  },
};

async function main() {
  // Copy webview static assets
  const webviewSrc = path.join(__dirname, 'src', 'webview');
  const webviewDist = path.join(__dirname, 'dist', 'webview');
  fs.mkdirSync(webviewDist, { recursive: true });
  for (const file of fs.readdirSync(webviewSrc)) {
    fs.copyFileSync(path.join(webviewSrc, file), path.join(webviewDist, file));
  }

  if (isWatch) {
    const ctx = await esbuild.context(webExtensionConfig);
    await ctx.watch();
    console.log('[watch] Build started…');
  } else {
    await esbuild.build(webExtensionConfig);
    console.log('Build complete.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
