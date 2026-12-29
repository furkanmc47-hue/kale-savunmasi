// src/ klasörünü ve assets/ içindeki modelleri tek bir game.js dosyasına paketler.
// Böylece oyun internetsiz çalışır ve index.html çift tıklanarak açılabilir.
// Kullanım:  node build.mjs   (lab sayfası için: node build.mjs lab)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
const mods = join(here, '..', '..', 'misket-labirent', 'node_modules'); // three + esbuild buradan
const require = createRequire(join(mods, 'x.js'));
const { build } = require('esbuild');
const lab = process.argv[2] === 'lab';

const assetsPlugin = {
  name: 'assets',
  setup(b) {
    b.onResolve({ filter: /^virtual:assets$/ }, () => ({ path: 'assets', namespace: 'assets' }));
    b.onLoad({ filter: /.*/, namespace: 'assets' }, () => {
      const dir = join(here, 'assets');
      const models = {};
      for (const f of readdirSync(dir)) if (f.endsWith('.glb')) models[f.slice(0, -4)] = readFileSync(join(dir, f)).toString('base64');
      const colormap = 'data:image/png;base64,' + readFileSync(join(dir, 'colormap.png')).toString('base64');
      // animasyonlu karakterler (Quaternius, CC0) ayrı tutulur: kendi malzemeleri ve iskeletleri var
      const chars = {}, cdir = join(dir, 'chars');
      for (const f of readdirSync(cdir)) if (f.endsWith('.glb')) chars[f.slice(0, -4)] = readFileSync(join(cdir, f)).toString('base64');
      return { contents: `export const models=${JSON.stringify(models)};export const colormap=${JSON.stringify(colormap)};export const chars=${JSON.stringify(chars)};`, loader: 'js' };
    });
  }
};

await build({
  entryPoints: [join(here, 'src', lab ? 'lab.js' : 'main.js')], bundle: true, format: 'iife', target: 'es2022', minify: !lab,
  outfile: join(here, lab ? 'lab.js' : 'game.js'), nodePaths: [mods], legalComments: 'none', logLevel: 'warning',
  plugins: [assetsPlugin]
});
// Tarayıcı önbelleği eski game.js'i tutmasın: index.html'deki adrese içerik özeti ekle
if (!lab) {
  const { createHash } = await import('node:crypto');
  const { writeFileSync } = await import('node:fs');
  const v = createHash('md5').update(readFileSync(join(here, 'game.js'))).digest('hex').slice(0, 10);
  const htmlPath = join(here, 'index.html');
  writeFileSync(htmlPath, readFileSync(htmlPath, 'utf8').replace(/src="game\.js(\?v=[^"]*)?"/, `src="game.js?v=${v}"`));
}
console.log((lab ? 'lab.js' : 'game.js') + ' hazır');
