import fs from 'node:fs';
import zlib from 'node:zlib';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { transformSync, version as minifierVersion } from 'esbuild';

const modules = ['core', 'levels', 'simulation', 'renderer', 'scene', 'services', 'engineering', 'app'];
const source = modules.map(name => fs.readFileSync(`src/${name}.js`, 'utf8')).join('\n;\n');
const css = fs.readFileSync('src/style.css', 'utf8');
const shell = fs.readFileSync('src/shell.html', 'utf8');
const sourceSHA256 = crypto.createHash('sha256').update(source).update(css).update(shell).digest('hex');
const bundledSource = 'globalThis.GRIDLOCK_BUILD=' + JSON.stringify({ sourceSHA256 }) + ';\n' + source;
const inline = (js, style) => shell.replace('/*STYLE*/', () => style).replace('/*SCRIPTS*/', () => js.replaceAll('</script', '<\\/script'));

// Build-time tools only. The resulting document has no external runtime dependencies.
const compactJS = transformSync(bundledSource, {
  loader: 'js', target: 'es2020', minify: true, charset: 'utf8',
  legalComments: 'none', treeShaking: false, sourcemap: false,
}).code;
const compactCSS = transformSync(css, { loader: 'css', minify: true, charset: 'utf8' }).code;
new vm.Script(compactJS, { filename: 'gridlock-inline.min.js' });
const original = inline(bundledSource, css);
const minified = inline(compactJS, compactCSS);
const output = process.argv.includes('--debug') ? original : minified;
fs.writeFileSync('index.html', output);
fs.writeFileSync('.nojekyll', '');

const sizes = {
  sourceSHA256,
  unminified: Buffer.byteLength(original),
  minified: Buffer.byteLength(minified),
  gzip: zlib.gzipSync(minified, { level: 9 }).length,
  brotli: zlib.brotliCompressSync(minified, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
  javascriptSource: Buffer.byteLength(bundledSource),
  javascriptMinified: Buffer.byteLength(compactJS),
  cssSource: Buffer.byteLength(css),
  cssMinified: Buffer.byteLength(compactCSS),
  deployedBytes: Buffer.byteLength(output),
  output: process.argv.includes('--debug') ? 'unminified debug' : 'minified',
  minifier: `esbuild ${minifierVersion}`,
  compression: 'Locally computed compressed sizes; hosting transfer encoding is separate.',
};
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/bundle-sizes.json', JSON.stringify(sizes, null, 2) + '\n');
console.log(sizes);
