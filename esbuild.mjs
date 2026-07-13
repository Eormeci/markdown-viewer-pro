import * as esbuild from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

await mkdir('dist/media', { recursive: true });
await Promise.all([
  copyFile('media/styles.css', 'dist/media/styles.css'),
  copyFile('media/export.css', 'dist/media/export.css'),
]);

const builds = [
  {
    entryPoints: ['src/extension.ts'],
    bundle: true,
    outfile: 'dist/extension.js',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
    sourcemap: true,
    minify: !watch,
  },
  {
    entryPoints: ['src/webview.ts'],
    bundle: true,
    outfile: 'dist/media/webview.js',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    sourcemap: true,
    minify: !watch,
  },
];

if (watch) {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
  console.log('İzleme başladı. Değişiklikler otomatik derlenecek.');
} else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}
