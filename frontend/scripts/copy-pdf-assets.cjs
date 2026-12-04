const fs = require('node:fs');
const path = require('node:path');

const packageFile = require.resolve('pdfjs-dist/package.json');
const source = path.dirname(packageFile);
const target = path.join(__dirname, '..', 'public', 'pdf-assets');
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  fs.cpSync(path.join(source, directory), path.join(target, directory), { recursive: true });
}
const { version } = require(packageFile);
fs.copyFileSync(path.join(source, 'legacy', 'build', 'pdf.worker.min.mjs'), path.join(target, `pdf.worker.${version}.mjs`));
