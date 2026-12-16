// Monta www/: os mesmos arquivos do site + o capacitor.js (ponte com o Android), que vai dentro do app.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const FILES = ['index.html', 'style.css', 'core.js', 'rotas.js', 'hist.js', 'fin.js', 'km.js', 'docs.js', 'main.js', 'manifest.webmanifest', 'icons', 'logos'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of FILES) cpSync(f, 'www/' + f, { recursive: true });
cpSync('node_modules/@capacitor/core/dist/capacitor.js', 'www/capacitor.js');
const html = readFileSync('www/index.html', 'utf8');
if (!html.includes('<script src="core.js"></script>')) throw new Error('index.html sem core.js');
writeFileSync('www/index.html', html.replace('<script src="core.js"></script>', '<script src="capacitor.js"></script>\n<script src="core.js"></script>'));
console.log('www/ pronto');
