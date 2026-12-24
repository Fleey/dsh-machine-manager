import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseInfo } from './release-info.mjs';

const sha = 'a'.repeat(40);
const base = {
  manifest: { name: 'dsh-machine-manager', version: '1.1.0', publishConfig: { registry: 'https://registry.npmjs.org/' } },
  tag: 'v1.1.0', dryRun: false, sha, onMain: true,
};

test('release routing keeps prereleases off latest', () => {
  assert.equal(releaseInfo(base).dist_tag, 'latest');
  for (const version of ['1.2.0-rc.1', '2.0.0-beta', '2.0.0-0']) {
    assert.equal(releaseInfo({ ...base, manifest: { ...base.manifest, version }, tag: `v${version}` }).dist_tag, 'next');
  }
});

test('release rejects missing, mismatched and malformed version tags', () => {
  for (const tag of ['', 'v1.2.0', 'main', 'v1.1.0\nsha=bad', '$(id)']) {
    assert.throws(() => releaseInfo({ ...base, tag }));
  }
  for (const version of ['01.1.0', '1.0.0-01', '1.0', '1.0.0+build', '1.0.0\nnext']) {
    assert.throws(() => releaseInfo({ ...base, manifest: { ...base.manifest, version }, tag: `v${version}` }));
  }
});

test('release rejects off-main commits and unresolved revisions', () => {
  assert.throws(() => releaseInfo({ ...base, onMain: false }));
  assert.throws(() => releaseInfo({ ...base, sha: 'main' }));
});

test('release rejects private packages and unexpected names or registries', () => {
  for (const change of [{ private: true }, { name: '@local/dsh-machine-manager' }, { publishConfig: { registry: 'https://example.com/' } }]) {
    assert.throws(() => releaseInfo({ ...base, manifest: { ...base.manifest, ...change } }));
  }
});

test('only dry runs can validate an untagged main commit', () => {
  assert.equal(releaseInfo({ ...base, tag: '', dryRun: true }).sha, sha);
  assert.throws(() => releaseInfo({ ...base, tag: '' }));
  assert.throws(() => releaseInfo({ ...base, tag: '', dryRun: true, onMain: false }));
  assert.throws(() => releaseInfo({ ...base, tag: 'v9.0.0', dryRun: true }));
});

test('CLI resolves annotated tags as data and rejects tags outside main', () => {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'dsh-release-git-'));
  const script = fileURLToPath(new URL('./release-info.mjs', import.meta.url));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Release Test', '-c', 'user.email=release@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const run = (tag, dryRun = false) => spawnSync(process.execPath, [script], {
    cwd: dir, encoding: 'utf8',
    env: { ...process.env, RELEASE_TAG: tag, DRY_RUN: String(dryRun), GITHUB_OUTPUT: '' },
  });
  try {
    git('init', '-b', 'main');
    writeFileSync(join(dir, 'package.json'), JSON.stringify(base.manifest));
    git('add', 'package.json');
    git('commit', '-m', 'Release fixture');
    const initial = git('rev-parse', 'HEAD');
    git('update-ref', 'refs/remotes/origin/main', initial);
    git('tag', '-a', 'v1.1.0', '-m', 'Release fixture');
    const tagged = run('v1.1.0');
    assert.equal(tagged.status, 0, tagged.stderr);
    assert.equal(JSON.parse(tagged.stdout).sha, initial);
    assert.equal(run('v1.1.0^{tree}').status, 1);
    assert.equal(run('').status, 1);
    assert.equal(run('', true).status, 0);
    git('checkout', '-b', 'candidate');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ ...base.manifest, version: '1.2.0' }));
    git('commit', '-am', 'Off-main candidate');
    git('tag', 'v1.2.0');
    git('checkout', 'main');
    const rejected = run('v1.2.0');
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /Only commits in origin\/main/);
  } finally {
    assert.equal(dirname(dir), root);
    rmSync(dir, { recursive: true, force: true });
  }
});
