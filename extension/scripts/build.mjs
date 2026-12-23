// node scripts/build.mjs [config.json]
import esbuild from 'esbuild';
import fs from 'node:fs';
import { buildManifest } from '../src/manifest.ts';

const config = JSON.parse(fs.readFileSync(process.argv[2] ?? 'config.json', 'utf8'));
if (!config.apiBase || !config.googleClientId) throw new Error('config.json: điền apiBase và googleClientId trước khi build');
if (!fs.existsSync('key.pub')) throw new Error('thiếu key.pub: xem README.md mục tạo khoá');
const publicKey = fs.readFileSync('key.pub', 'utf8').trim();

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist', { recursive: true });
await esbuild.build({
  entryPoints: { background: 'src/background.ts', content: 'src/content/index.ts', menu: 'src/menu.ts', options: 'src/options.ts' },
  outdir: 'dist', bundle: true, format: 'iife', target: 'chrome110', minify: false,
  define: { __CONFIG__: JSON.stringify({ apiBase: config.apiBase, googleClientId: config.googleClientId, webUrl: config.webUrl ?? '' }) },
});
for (const f of ['menu.html', 'options.html', 'page.css']) fs.copyFileSync(`src/${f}`, `dist/${f}`);
fs.cpSync('icons', 'dist/icons', { recursive: true });
fs.writeFileSync('dist/manifest.json', JSON.stringify(buildManifest(config, publicKey, process.env.VERSION ?? undefined), null, 2));
console.log('dist/ ready');
