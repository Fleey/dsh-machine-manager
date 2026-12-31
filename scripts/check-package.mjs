import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const temporaryRoot = realpathSync(tmpdir());
const work = mkdtempSync(join(temporaryRoot, 'dsh-machine-package-'));
const keep = process.argv.includes('--keep');
let verified = false;

try {
  // npm is supplied by the developer/CI toolchain; the plugin has no dependencies.
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const [pack] = JSON.parse(execFileSync(npm, ['pack', '--ignore-scripts', '--json', '--pack-destination', work], { encoding: 'utf8' }));
  const source = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(source.name, 'dsh-machine-manager');
  assert.notEqual(source.private, true);
  assert.equal(pack.filename, `dsh-machine-manager-${source.version}.tgz`);
  const tarball = join(work, pack.filename);
  const integrity = `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;
  assert.equal(integrity, pack.integrity, 'The package bytes must match npm pack metadata.');
  const files = new Set(pack.files.map(file => file.path));
  const hasGallery = existsSync('screenshots.json');
  const gallery = hasGallery ? JSON.parse(readFileSync('screenshots.json', 'utf8')) : [];
  if (hasGallery) assert.ok(Array.isArray(gallery) && gallery.length >= 1 && gallery.length <= 8);
  const required = ['package.json', 'index.js', 'ssh-store.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md', 'LICENSE', 'assets/icon-256.png', ...(hasGallery ? ['screenshots.json', ...gallery] : [])];
  for (const file of required) assert.ok(files.has(file), `Missing packed file: ${file}`);
  for (const file of files) assert.ok(required.includes(file), `Unexpected packed file: ${file}`);
  const archive = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).trim().split('\n');
  for (const file of archive) {
    assert.ok(file.startsWith('package/') && !file.split('/').includes('..') && !file.includes('\\'), `Invalid archive path: ${file}`);
  }
  const extracted = join(work, 'extracted');
  mkdirSync(extracted);
  execFileSync('tar', ['-xzf', tarball, '-C', extracted]);
  const root = join(extracted, 'package');
  const packed = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(packed.name, source.name);
  assert.equal(packed.version, source.version);
  assert.notEqual(packed.private, true);
  assert.equal(packed.publishConfig?.access, 'public');
  assert.equal(packed.publishConfig?.registry, 'https://registry.npmjs.org/');
  // Each supported DSH minor needs its own prerelease floor while DSH is on 0.x.
  const ranges = packed.engines.dsh.split(/\s*\|\|\s*/);
  for (const range of ['^0.3.0-rc.3', '^0.4.0-rc.1']) {
    assert.ok(ranges.includes(range), `Missing packed DSH compatibility range: ${range}`);
  }
  assert.equal(packed.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(packed.dsh?.client?.platform, 'web');
  assert.equal(packed.exports['./client'], './client.js');
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');
  assert.match(patch, /^\s+name: ['"]?dsh-machine-manager['"]?\s*$/m);
  const client = readFileSync(join(root, 'client.js'), 'utf8');
  assert.match(client, /\bid:\s*['"]dsh-machine-manager['"]/);
  for (const target of Object.values(packed.exports)) {
    assert.equal(typeof target, 'string');
    for (const locale of target.includes('*') ? ['en', 'zh'] : [null]) {
      assert.ok(existsSync(join(root, locale ? target.replace('*', locale) : target)), `Missing export: ${target}`);
    }
  }
  for (const [, image] of readFileSync(join(root, 'README.md'), 'utf8').matchAll(/!\[[^\]]*\]\((assets\/[^)]+)\)/g)) {
    assert.ok(files.has(image), `Broken README image: ${image}`);
  }
  const plugin = await import(pathToFileURL(join(root, 'index.js')).href);
  assert.equal(typeof plugin.apply, 'function');
  assert.equal(typeof plugin.MachineManager, 'function');
  for (const locale of ['en', 'zh']) JSON.parse(readFileSync(join(root, 'locale', `${locale}.json`), 'utf8'));
  verified = true;
  console.log(`Verified ${pack.name}@${pack.version}: ${files.size} files, ${pack.size} compressed bytes.`);
  console.log(`Integrity: ${integrity}`);
  if (keep) {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tarball=${tarball}\n`);
    console.log(`Package: ${tarball}`);
  }
} finally {
  // Only remove this invocation's freshly created, resolved temporary directory.
  assert.equal(dirname(resolve(work)), temporaryRoot);
  assert.ok(basename(work).startsWith('dsh-machine-package-'));
  if (!keep || !verified) rmSync(work, { recursive: true, force: true });
}
