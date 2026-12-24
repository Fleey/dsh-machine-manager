import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutMatches, verifiedTests } from './ci-reuse.mjs';

const sha = 'c'.repeat(40);
const context = { sha, repositoryId: 42, workflowId: 5 };
const run = {
  id: 100, run_attempt: 1, workflow_id: 5, head_repository: { id: 42 }, head_sha: sha,
  event: 'push', head_branch: 'main', path: '.github/workflows/test.yml',
  status: 'completed', conclusion: 'success',
};
const page = {
  total_count: 4,
  jobs: ['ubuntu-latest', 'macos-latest'].flatMap(os => ['22', '24'].map(node => ({
    name: `${os} / Node ${node}`, run_id: 100, run_attempt: 1, head_sha: sha, status: 'completed', conclusion: 'success',
    steps: ['Check JavaScript syntax', 'Run isolated storage and API tests', 'Verify packed plugin and assets']
      .map(name => ({ name, status: 'completed', conclusion: 'success' })),
  }))),
};

test('CI reuse accepts only a complete same-commit four-job matrix', () => {
  assert.equal(verifiedTests(run, page, context), true);
  const intel = { ...page, jobs: page.jobs.map(job => ({ ...job, name: job.name.replace('macos-latest', 'macos-15-intel') })) };
  assert.equal(verifiedTests(run, intel, context), true);
});

test('CI reuse rejects wrong repository, workflow, commit, event or branch', () => {
  for (const change of [
    { workflow_id: 7 }, { head_repository: { id: 99 } }, { head_sha: 'd'.repeat(40) },
    { event: 'pull_request' }, { event: 'workflow_dispatch' }, { head_branch: 'feature' },
    { path: '.github/workflows/other.yml' }, { status: 'in_progress' }, { conclusion: 'cancelled' },
  ]) assert.equal(verifiedTests({ ...run, ...change }, page, context), false);
});

test('CI reuse rejects skipped, missing, duplicate or foreign jobs', () => {
  for (const change of [
    { conclusion: 'skipped' }, { conclusion: 'failure' }, { status: 'queued' },
    { head_sha: 'd'.repeat(40) }, { run_id: 101 }, { run_attempt: 2 }, { name: page.jobs[1].name },
    { steps: [] }, { steps: page.jobs[0].steps.map(step => ({ ...step, conclusion: 'skipped' })) },
  ]) {
    const jobs = page.jobs.map((job, index) => index === 0 ? { ...job, ...change } : job);
    assert.equal(verifiedTests(run, { ...page, jobs }, context), false);
  }
  assert.equal(verifiedTests(run, { ...page, jobs: page.jobs.slice(1) }, context), false);
  assert.equal(verifiedTests(run, { ...page, total_count: 5 }, context), false);
  assert.equal(verifiedTests(run, { jobs: [], total_count: 0 }, context), false);
});

test('CI reuse verifies the actual checkout commit before test code ran', () => {
  const log = [
    '##[group]Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
    '[command]/usr/bin/git log -1 --format=%H', sha,
    '##[group]Run actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020',
    '[command]/usr/bin/git log -1 --format=%H', 'd'.repeat(40),
  ].map(line => `2026-12-24T01:53:58.9521770Z ${line}`).join('\n');
  assert.equal(checkoutMatches(log, sha), true);
  assert.equal(checkoutMatches(log.replace(sha, 'd'.repeat(40)), sha), false);
  assert.equal(checkoutMatches(log.slice(log.indexOf('Run actions/setup-node')), sha), false);
  assert.equal(checkoutMatches('no checkout evidence', sha), false);
});
