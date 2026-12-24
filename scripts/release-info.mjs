import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function releaseInfo({ manifest, tag, dryRun, sha, onMain }) {
  assert.equal(manifest.name, 'dsh-machine-manager', 'Unexpected npm package name.');
  assert.notEqual(manifest.private, true, 'The package must be publishable.');
  const version = manifest.version;
  const identifier = '(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)';
  const semver = new RegExp(`^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)(?:-(${identifier}(?:\\.${identifier})*))?$`);
  assert.equal(typeof version, 'string', 'A version is required.');
  assert.match(version, semver, 'Use a release version without build metadata.');
  assert.equal(manifest.publishConfig?.registry, 'https://registry.npmjs.org/', 'Unexpected npm registry.');
  assert.equal(onMain, true, 'Only commits in origin/main can be released.');
  assert.match(sha, /^[a-f0-9]{40}$/, 'Expected a resolved commit SHA.');
  if (!dryRun || tag) {
    assert.equal(tag, `v${version}`, 'The tag must be v<package.json version>.');
  }
  return { sha, version, dist_tag: version.includes('-') ? 'next' : 'latest' };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = process.env.RELEASE_TAG || '';
  // Validate before using the tag as a Git revision; no shell evaluates input.
  assert.ok(!tag || /^v[0-9A-Za-z.-]+$/.test(tag), 'Invalid release tag.');
  const head = tag ? git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`) : git('rev-parse', 'HEAD');
  const info = releaseInfo({
    // Run the validator from main, and read only data from the candidate commit.
    manifest: JSON.parse(git('show', `${head}:package.json`)),
    tag,
    dryRun: process.env.DRY_RUN === 'true',
    sha: head,
    onMain: spawnSync('git', ['merge-base', '--is-ancestor', head, 'refs/remotes/origin/main']).status === 0,
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(info).map(([key, value]) => `${key}=${value}\n`).join(''));
  }
  console.log(JSON.stringify(info, null, 2));
}
