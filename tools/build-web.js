// Builds the web version of CG Motion into dist-web (Vercel runs this: see vercel.json).
//   /            the CG Motion page: download buttons, features, release notes
//   /app/        the editor itself, running in the browser
//   /docs/       the user guide (PDF)
// Run it yourself with:  node tools/build-web.js   then open dist-web/index.html through a web server.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist-web');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.version || '').replace(/^(\d+\.\d+)\.0$/, '$1');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
function copy(from, to) { fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true }); }

/* the editor */
copy('app', 'app');
/* the Lottie player, in the app folder (node_modules is not served) */
let lottie = null;
try { lottie = require.resolve('lottie-web/build/player/lottie.min.js', { paths: [root] }); } catch (e) {}
const index = path.join(out, 'app', 'index.html');
let html = fs.readFileSync(index, 'utf8');
if (lottie) {
  fs.mkdirSync(path.join(out, 'app', 'vendor'), { recursive: true });
  fs.copyFileSync(lottie, path.join(out, 'app', 'vendor', 'lottie.min.js'));
  html = html.replace('<script src="../node_modules/lottie-web/build/player/lottie.min.js"', '<script>window.__lottieSrc = "vendor/lottie.min.js";</script>\n<script src="vendor/lottie.min.js"');
} else console.warn('lottie-web is not installed: Lottie layers will not play in the web version (run npm install).');
html = html.replace('<head>', '<head>\n<meta name="viewport" content="width=device-width,initial-scale=1">');
fs.writeFileSync(index, html);
/* the version the editor shows (it reads ../package.json) */
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version }, null, 2));
/* the guide and the pictures for the page */
if (fs.existsSync(path.join(root, 'docs', 'CG Motion Guide.pdf'))) copy('docs/CG Motion Guide.pdf', 'docs/CG Motion Guide.pdf');
copy('docs/images', 'img');
/* the page */
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(root, 'tools', 'web-index.html'), 'utf8').split('{{VERSION}}').join(version));

/* the same check as the desktop build: every editor script is there */
const need = ['app/index.html', 'app/runtime.js', 'app/style.css', 'app/js/core.js', 'app/js/io.js', 'index.html'];
const srcJs = fs.readdirSync(path.join(root, 'app', 'js')).filter((f) => f.endsWith('.js')).map((f) => 'app/js/' + f);
const missing = need.concat(srcJs).filter((f) => !fs.existsSync(path.join(out, f)));
if (missing.length) { console.error('Web build FAILED: missing ' + missing.join(', ')); process.exit(1); }
const scripts = (html.match(/<script src="([^"]+)"/g) || []).map((s) => s.slice(13, -1)).filter((s) => !/^https?:/.test(s) && !/node_modules\/lottie-web/.test(s));
const broken = scripts.filter((s) => !fs.existsSync(path.join(out, 'app', s)));
if (broken.length) { console.error('Web build FAILED: index.html loads files that are not there: ' + broken.join(', ')); process.exit(1); }
console.log('Web build ready in dist-web: CG Motion ' + version + (lottie ? ', with Lottie' : ', without Lottie') + '.');
