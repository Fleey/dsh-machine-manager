import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function verifiedTests(run, page, { sha, repositoryId, workflowId }) {
  if (!Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1
    || run.workflow_id !== workflowId || run.head_repository?.id !== repositoryId || run.head_sha !== sha
    || run.event !== 'push' || run.head_branch !== 'main' || run.path !== '.github/workflows/test.yml'
    || run.status !== 'completed' || run.conclusion !== 'success') return false;
  const jobs = page.jobs;
  if (!Array.isArray(jobs) || jobs.length !== 4 || page.total_count !== 4) return false;
  if (jobs.some(job => job.run_id !== run.id || job.head_sha !== sha
    || job.run_attempt !== run.run_attempt || job.status !== 'completed' || job.conclusion !== 'success')) return false;
  const requiredSteps = ['Check JavaScript syntax', 'Run isolated storage and API tests', 'Verify packed plugin and assets'];
  if (jobs.some(job => requiredSteps.some(name => {
    const steps = job.steps?.filter(step => step.name === name) || [];
    return steps.length !== 1 || steps[0].status !== 'completed' || steps[0].conclusion !== 'success';
  }))) return false;
  const names = new Set(jobs.map(job => job.name));
  if (names.size !== 4) return false;
  return ['macos-latest', 'macos-15-intel'].some(os =>
    ['ubuntu-latest', os].every(image => ['22', '24'].every(node => names.has(`${image} / Node ${node}`))));
}

export function checkoutMatches(log, sha) {
  const lines = log.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').split(/\r?\n/)
    .map(line => line.replace(/^\d{4}-\d{2}-\d{2}T\S+\s+/, '').trim());
  const start = lines.findIndex(line => line === '##[group]Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262');
  const end = lines.findIndex((line, index) => index > start && line.startsWith('##[group]Run actions/setup-node@'));
  if (start < 0 || end < 0) return false;
  const section = lines.slice(start, end);
  const index = section.findIndex(line => /^\[command\].*\/git log -1 --format=%H$/.test(line));
  return index >= 0 && section[index + 1] === sha;
}

function api(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sha = process.env.RELEASE_SHA;
  assert.match(sha || '', /^[a-f0-9]{40}$/, 'A verified release SHA is required.');
  const repository = 'Fleey/dsh-machine-manager';
  let found;
  let attempt;
  try {
    const repo = api(`repos/${repository}`);
    const workflow = api(`repos/${repository}/actions/workflows/test.yml`);
    const { workflow_runs: runs } = api(`repos/${repository}/actions/workflows/${workflow.id}/runs?head_sha=${sha}&event=push&branch=main&per_page=30`);
    for (const run of runs) {
      if (run.status !== 'completed' || run.conclusion !== 'success') continue;
      const jobs = api(`repos/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
      if (!verifiedTests(run, jobs, { sha, repositoryId: repo.id, workflowId: workflow.id })) continue;
      const logsMatch = jobs.jobs.every(job => {
        // Capture and sanitize logs in memory; never emit terminal control sequences.
        const log = execFileSync('gh', ['api', `repos/${repository}/actions/jobs/${job.id}/logs`, '--allow-escape-sequences'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024, timeout: 30_000 });
        return checkoutMatches(log, sha);
      });
      if (logsMatch) {
        found = `https://github.com/${repository}/actions/runs/${run.id}`;
        attempt = run.run_attempt;
        break;
      }
    }
  } catch {
    // API errors never count as successful tests; run the full matrix instead.
    console.log('Could not reuse verified CI evidence; the full test matrix will run.');
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tested=${Boolean(found)}\n`);
  if (found && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Reused successful four-job CI with matching checkout logs for commit \`${sha}\`: ${found} (attempt ${attempt})\n`);
  }
  console.log(JSON.stringify({ tested: Boolean(found), sha, run: found || null, attempt: attempt || null }, null, 2));
}
