import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MachineManager, apply, createHandler, createTool } from './index.js';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-machine-api-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'config');
  await writeFile(file, 'Host demo\n    HostName 192.0.2.1\n    User ubuntu\n    ServerAliveInterval 30\n', { mode: 0o600 });
  return new MachineManager(file);
}

async function request(manager, { method = 'GET', input, raw, peer = { principal: { kind: 'owner' } }, headers = {} } = {}) {
  const req = {
    method, headers: { host: 'localhost:8080', 'x-dsh-machine-manager': '1', 'content-type': 'application/json', ...headers },
    async *[Symbol.asyncIterator]() { if (raw !== undefined || input !== undefined) yield Buffer.from(raw ?? JSON.stringify(input)); },
  };
  const res = {
    headers: {}, setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); },
    end(body) { this.body = JSON.parse(body); },
  };
  await createHandler(manager)(req, res, peer);
  return res;
}

test('DSH activation registers the authenticated route and host-independent tool and releases both on reload', () => {
  const routes = new Map();
  const tools = new Map();
  const disposers = [];
  const ctx = {
    effect: setup => disposers.push(setup()),
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
  };
  apply(ctx);
  const route = routes.get('/api/local-machine-manager');
  assert.equal(route.kind, 'exact');
  assert.equal(route.auth, 'required');
  assert.equal(typeof route.handler, 'function');
  assert.equal(tools.get('manage_ssh_machines').host, 'independent');
  for (const dispose of disposers.reverse()) dispose();
  assert.equal(routes.size, 0);
  assert.equal(tools.size, 0);
});

test('HTTP rejects non-owner, missing custom header and cross-origin requests', async t => {
  const manager = await fixture(t);
  for (const options of [{ peer: undefined }, { peer: { principal: { kind: 'guest' } } }, { headers: { 'x-dsh-machine-manager': '' } }, { headers: { origin: 'https://evil.example' } }]) {
    // An explicit null represents an unauthenticated peer in the adapter.
    if ('peer' in options && options.peer === undefined) options.peer = null;
    assert.equal((await request(manager, options)).status, 403);
  }
});

test('HTTP lists configuration without cache and rejects invalid methods and bodies', async t => {
  const manager = await fixture(t);
  const result = await request(manager);
  assert.equal(result.status, 200);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.equal(result.body.machines[0].alias, 'demo');
  assert.equal((await request(manager, { method: 'DELETE' })).status, 405);
  assert.equal((await request(manager, { method: 'POST', raw: '{' })).status, 400);
  assert.equal((await request(manager, { method: 'POST', input: [] })).status, 400);
  assert.equal((await request(manager, { method: 'POST', input: {}, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await request(manager, { method: 'POST', raw: 'x'.repeat(17000) })).status, 413);
});

test('HTTP and agent tool use identical list/save semantics and detect stale revisions', async t => {
  const manager = await fixture(t);
  const initial = await manager.list();
  const existing = initial.machines[0];
  const machine = Object.fromEntries(['alias', 'hostname', 'user', 'port', 'identityFile', 'proxyJump'].map(key => [key, existing[key] ?? '']));
  machine.hostname = '192.0.2.2';
  const result = await request(manager, { method: 'POST', input: { revision: initial.revision, id: existing.id, machine } });
  assert.equal(result.status, 200);
  assert.equal(result.body.machines[0].hostname, '192.0.2.2');
  assert.ok(result.body.backup);
  assert.match(await readFile(manager.store.file, 'utf8'), /ServerAliveInterval 30/);
  const stale = await request(manager, { method: 'POST', input: { revision: initial.revision, id: existing.id, machine } });
  assert.equal(stale.status, 409);
  const tool = createTool(manager, { request: async () => 'allowed-once' });
  assert.deepEqual(await tool.execute({ action: 'list' }, {}), await manager.list());
  const state = await manager.list();
  machine.hostname = '192.0.2.3';
  const toolSaved = await tool.execute({ action: 'save', revision: state.revision, id: state.machines[0].id, machine }, { agent: { id: 'test' }, signal: new AbortController().signal });
  assert.equal(toolSaved.machines[0].hostname, '192.0.2.3');
  assert.equal((await request(manager)).body.machines[0].hostname, '192.0.2.3');
});

test('agent save fails closed on missing, rejected or cancelled authority', async t => {
  const manager = await fixture(t);
  const before = await readFile(manager.store.file, 'utf8');
  for (const outcome of ['rejected', 'cancelled', 'unavailable']) {
    const tool = createTool(manager, { request: async () => outcome });
    await assert.rejects(tool.execute({ action: 'save', machine: { alias: 'test' } }, { agent: { id: 'test' }, signal: new AbortController().signal }), /not authorized/);
  }
  await assert.rejects(createTool(manager, {}).execute({ action: 'save' }, {}), /active agent/);
  assert.equal(await readFile(manager.store.file, 'utf8'), before);
});

test('full access saves use the session policy without asking for another approval', async t => {
  const manager = await fixture(t);
  const state = await manager.list();
  const machine = Object.fromEntries(['alias', 'hostname', 'user', 'port', 'identityFile', 'proxyJump'].map(key => [key, state.machines[0][key] ?? '']));
  machine.user = 'admin';
  const session = {};
  const tool = createTool(manager, { request() { throw new Error('Unexpected approval request'); } }, {
    resolve(request) { assert.equal(request.session, session); return { mode: 'danger-full-access' }; },
  });
  const saved = await tool.execute({ action: 'save', revision: state.revision, id: state.machines[0].id, machine }, { agent: { id: 'test', session }, signal: new AbortController().signal });
  assert.equal(saved.machines[0].user, 'admin');
});
