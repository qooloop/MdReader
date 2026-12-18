import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const dist = join(await realpath('.'), 'dist');
const previous = await realpath(dist).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (previous && previous !== dist) throw new Error(`Unexpected build output path: ${previous}`);
await rm(dist, { recursive: true, force: true });
await mkdir('dist/fonts', { recursive: true });
await build({
  entryPoints: ['src/app.js'], bundle: true, format: 'esm', splitting: true,
  target: 'edge120', outdir: 'dist', minify: true, legalComments: 'eof',
});
await cp('index.html', 'dist/index.html');
await cp('src/ui.css', 'dist/ui.css');
await cp('../build/appicon.png', 'dist/icon.png');
const katex = 'node_modules/katex/dist';
const katexCss = await readFile(`${katex}/katex.min.css`, 'utf8');
await writeFile('dist/katex.css', katexCss.replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\)\s*format\("[^"]+"\)/g, ''));
const fonts = await readdir(`${katex}/fonts`);
await Promise.all(fonts.filter(name => name.endsWith('.woff2')).map(name => cp(`${katex}/fonts/${name}`, `dist/fonts/${name}`)));
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const notices = [];
for (const [folder, version] of Object.entries(lock.packages)) {
  if (!folder || version.dev) continue;
  const names = await readdir(folder).catch(() => []);
  const name = folder.split('node_modules/').at(-1);
  for (const file of names.filter((file) => /^(licen[sc]e|copying|notice)(\.|$)/i.test(file))) {
    notices.push(`===== ${name}@${version.version} / ${file} =====\n${await readFile(`${folder}/${file}`, 'utf8')}`);
  }
}
await writeFile('dist/THIRD-PARTY.txt', notices.join('\n\n'));
execFileSync('go', ['run', '../build/pack-assets', 'dist', 'dist.zip'], { stdio: 'inherit' });
