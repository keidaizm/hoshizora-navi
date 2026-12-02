/* 分割ファイルから、依存のない1ファイル版 dist/index.html を作る */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(resolve(root, p), 'utf8');

const html = read('index.html')
  .replace('<link rel="stylesheet" href="assets/styles.css">', `<style>\n${read('assets/styles.css')}</style>`)
  .replace('<script src="assets/astro.js"></script>', `<script>\n${read('assets/astro.js')}</script>`)
  .replace('<script src="assets/app.js"></script>', `<script>\n${read('assets/app.js')}</script>`);

mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(root, 'dist/index.html'), html);
console.log(`dist/index.html を書き出しました（${(html.length/1024).toFixed(1)} KB）`);
