import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const gasBuildDir = path.join(root, 'dist-gas');
const distDir = fs.existsSync(gasBuildDir) ? gasBuildDir : path.join(root, 'dist');
const gasDir = path.join(root, 'gas');

const indexPath = path.join(distDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('index.html not found in build output. Run `npm run build` first.');
  process.exit(1);
}

let html = fs.readFileSync(indexPath, 'utf8');

// Inline external stylesheets built by Vite into <style>
html = html.replace(
  /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
  (_match, href) => {
    const relPath = href.replace(/^\.\//, '').replace(/^\//, '');
    const cssPath = path.join(distDir, relPath);
    if (!fs.existsSync(cssPath)) return _match;
    const css = fs.readFileSync(cssPath, 'utf8');
    return `<style>\n${css}\n</style>`;
  },
);

// Inline external module scripts built by Vite into <script type="module">
html = html.replace(
  /<script\s+[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
  (_match, src) => {
    const relPath = src.replace(/^\.\//, '').replace(/^\//, '');
    const jsPath = path.join(distDir, relPath);
    if (!fs.existsSync(jsPath)) return _match;
    // Escape closing </script> inside bundled JS strings
    const js = fs.readFileSync(jsPath, 'utf8').replace(/<\/script>/gi, '<\\/script>');
    return `<script type="module">\n${js}\n</script>`;
  },
);

fs.mkdirSync(gasDir, { recursive: true });
const outPath = path.join(gasDir, 'Index.html');
fs.writeFileSync(outPath, html, 'utf8');

if (fs.existsSync(gasBuildDir)) {
  fs.rmSync(gasBuildDir, { recursive: true, force: true });
}

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`✓ Generated single-file GAS frontend: gas/Index.html (${sizeKb} KB)`);
