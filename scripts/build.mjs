import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateCatalogue } from '../catalogue.mjs';

const root = new URL('../', import.meta.url);
const output = new URL('../dist/', import.meta.url);
for (const path of ['app.js', 'catalogue.mjs', 'theme.js']) {
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL(path, root))], { stdio: 'inherit' });
}
const catalogue = validateCatalogue(JSON.parse(await readFile(new URL('data/releases.json', root), 'utf8')));
if (!catalogue.songs?.length) throw new Error('The complete song catalogue is missing.');
for (const release of catalogue.releases) {
  const image = await readFile(new URL(release.cover, root));
  if (image[0] !== 0xff || image[1] !== 0xd8) throw new Error(`Cover image missing or invalid: ${release.title}`);
}
await mkdir(output, { recursive: true });
for (const path of ['index.html', 'styles.css', 'app.js', 'theme.js', 'catalogue.mjs', 'assets', 'data']) {
  await cp(new URL(path, root), new URL(path, output), { recursive: true });
}
await writeFile(new URL('.nojekyll', output), '');
console.log('Built static website in dist.');
