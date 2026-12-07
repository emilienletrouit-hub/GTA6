// Construit VICE_HORIZON_STANDALONE.html : tout le jeu inline, jouable en double-clic (file://)
import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
const ORDER = [
  'constants.js', 'physics.js', 'input.js', 'audio.js', 'weather.js', 'world.js',
  'vehicles.js', 'player.js', 'traffic.js', 'npc.js', 'police.js', 'camera.js', 'ui.js', 'main.js',
];

const seen = new Set();
const externImports = new Set();
const bodies = [];

function stripExports(src) {
  return src
    .split('\n')
    .filter((l) => !/^\s*export\s*\{[^}]*\}\s*(from\s*['"].*['"])?\s*;?\s*$/.test(l))
    .map((l) => l.replace(/^export\s+(default\s+)?(const|let|var|function|class)\b/, '$2'))
    .join('\n');
}

for (const file of ORDER) {
  let src = readFileSync(join(ROOT, 'src', file), 'utf8');
  // collecter les imports externes (three / addons), les retirer du corps
  src = src.replace(/^\s*import\s+([^;]*?)\s*from\s*(['"])(three[^'"]*)\2\s*;?\s*$/gm, (m, names, q, spec) => {
    externImports.add(`import ${names} from '${spec}';`);
    return '';
  });
  // retirer les imports relatifs (tout est inline)
  src = src.replace(/^\s*import\s+[^;]*?from\s*['"]\.\/[^'"]*['"]\s*;?\s*$/gm, '');
  // détection de doublons top-level
  for (const m of src.matchAll(/^(const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(m[2])) throw new Error(`Doublon top-level "${m[2]}" (${file})`);
    seen.add(m[2]);
  }
  bodies.push(`/* ===== ${file} ===== */\n${stripExports(src).trim()}`);
}

const bundle = `${[...externImports].join('\n')}\n\n${bodies.join('\n\n')}\n`;

// vérifier que le bundle parse
const { execFileSync } = await import('child_process');
execFileSync('node', ['--input-type=module', '--check'], { input: bundle });

const css = readFileSync(join(ROOT, 'style.css'), 'utf8');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
let out = html
  .replace(/<link rel="stylesheet" href="style.css">/, () => `<style>\n${css}\n</style>`)
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, () => `<script type="importmap">
{
  "imports": {
    "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
  }
}
</script>`)
  .replace(/<script type="module" src="src\/main.js"><\/script>/, () => `<script type="module">\n${bundle}\n</script>`);
if (out === html) throw new Error('Remplacement du script principal échoué');

const dest = join(ROOT, '..', 'LANCE-MOI.html');
writeFileSync(dest, out);
console.log('OK →', dest, `(${(out.length / 1024).toFixed(0)} Ko)`);
