/* Build/package the real web app; no duplicate UI implementation. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const workspace = path.resolve(__dirname, '../..');
const frontend = path.join(workspace, 'frontend');
const android = path.join(workspace, 'mobile/portal-android');
const destination = path.join(android, 'app/src/main/assets/web');
function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => entry.isDirectory() ? files(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
}
function hash(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function sourceHash() {
  const source = [...files(path.join(frontend, 'src')), ...files(path.join(frontend, 'public')),
    path.join(frontend, 'package.json'), path.join(frontend, 'tsconfig.json')];
  if (fs.existsSync(path.join(frontend, 'package-lock.json'))) source.push(path.join(frontend, 'package-lock.json'));
  return crypto.createHash('sha256').update(source.sort().map(file => `${path.relative(frontend, file).replaceAll('\\', '/')}:${hash(file)}`).join('\n')).digest('hex');
}
if (process.argv.includes('--verify')) {
  const metadata = JSON.parse(fs.readFileSync(path.join(destination, 'shine-build.json'), 'utf8'));
  if (metadata.sourceHash !== sourceHash()) throw new Error('Web source changed; rebuild the Android assets.');
  for (const [name, digest] of Object.entries(metadata.assets)) {
    if (hash(path.join(destination, name)) !== digest) throw new Error(`Packaged web asset changed: ${name}`);
  }
  console.log(`Verified ${Object.keys(metadata.assets).length} web assets and current source hash.`);
  process.exit(0);
}
const initialSourceHash = sourceHash();
const build = spawnSync(process.execPath, [path.join(frontend, 'node_modules/react-scripts/scripts/build.js')], {
  cwd: frontend, stdio: 'inherit', env: { ...process.env, GENERATE_SOURCEMAP: 'false', CI: 'false',
    REACT_APP_API_BASE_URL: '', PUBLIC_URL: '/', BUILD_PATH: 'build' },
});
if (build.status !== 0) process.exit(build.status || 1);
if (sourceHash() !== initialSourceHash) throw new Error('Web source changed during compilation; rebuild before packaging.');
fs.mkdirSync(destination, { recursive: true });
// Only this script-owned generated directory is replaceable, with containment
// checked before removal. Existing source and native screens are preserved.
for (const item of fs.readdirSync(destination)) {
  const target = path.resolve(destination, item);
  if (!target.startsWith(destination + path.sep)) throw new Error('Unsafe generated asset path');
  fs.rmSync(target, { recursive: true, force: true });
}
fs.cpSync(path.join(frontend, 'build'), destination, { recursive: true });
const assets = Object.fromEntries(files(destination).map(file => [path.relative(destination, file).replaceAll('\\', '/'), hash(file)]));
const metadata = { sourceHash: sourceHash(), assets };
fs.writeFileSync(path.join(destination, 'shine-build.json'), JSON.stringify(metadata, null, 2));
fs.writeFileSync(path.join(android, 'portal-source.sha256'), metadata.sourceHash + '\n');
const drawable = path.join(android, 'app/src/main/res/drawable');
fs.mkdirSync(drawable, { recursive: true });
fs.copyFileSync(path.join(frontend, 'public/assets/shine-logo.png'), path.join(drawable, 'shine_logo.png'));
for (const name of ['gradlew', 'gradlew.bat', 'gradle/wrapper/gradle-wrapper.jar']) {
  const output = path.join(android, name);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.copyFileSync(path.join(workspace, 'mobile/android', name), output);
}
const localSdk = path.join(workspace, 'mobile/android/local.properties');
if (fs.existsSync(localSdk)) fs.copyFileSync(localSdk, path.join(android, 'local.properties'));
console.log(`Packaged ${Object.keys(assets).length} original web assets. No APK/AAB has been generated yet.`);
