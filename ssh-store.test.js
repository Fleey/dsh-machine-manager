import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MachineStore, MachineError } from './ssh-store.js';

async function fixture(t, text) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-machine-store-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'config');
  if (text !== undefined) await fs.writeFile(file, text, { mode: 0o640 });
  return { dir, file, store: new MachineStore(file) };
}
const machine = (overrides = {}) => ({ alias: 'win_gpu', hostname: '192.0.2.10', user: 'alice', port: '22', identityFile: '', proxyJump: '', ...overrides });
const code = (expected) => (error) => error instanceof MachineError && error.code === expected;
async function edit(store, change = {}) {
  const current = await store.list();
  const row = current.machines[0];
  const fields = Object.fromEntries(['alias', 'hostname', 'user', 'port', 'identityFile', 'proxyJump'].map((key) => [key, row[key]]));
  return store.save({ revision: current.revision, id: row.id, machine: { ...fields, ...change } });
}

test('CRLF, comments, unknown options and other blocks survive a targeted update', async (t) => {
  const original = '# machines\r\nHost win_gpu # GPU\r\n\tHostName = 192.0.2.10  # local\r\n  User alice\r\n  Port 22\r\n  ServerAliveInterval 30\r\n\r\nHost other\r\n  HostName example.org\r\n';
  const { store, file } = await fixture(t, original);
  const before = await store.list();
  const saved = await edit(store, { hostname: '192.0.2.11' });
  assert.equal(await fs.readFile(file, 'utf8'), original.replace('192.0.2.10', '192.0.2.11'));
  assert.equal(saved.machines[0].id, before.machines[0].id);
  assert.equal(saved.machines[0].hostname, '192.0.2.11');
  assert.notEqual(saved.revision, before.revision);
});

test('empty and absent configurations can add a host without reading private keys', async (t) => {
  for (const initial of ['', undefined]) {
    const { store, file } = await fixture(t, initial);
    const current = await store.list();
    assert.deepEqual(current.machines, []);
    const saved = await store.save({ revision: current.revision, machine: machine({ identityFile: '/nonexistent/private key' }) });
    assert.equal(saved.machines[0].alias, 'win_gpu');
    assert.equal(saved.machines[0].identityFile, '/nonexistent/private key');
    assert.equal(saved.backup === null, initial === undefined);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  }
});

test('duplicate aliases, including multi-alias blocks and case changes, are rejected', async (t) => {
  const { store } = await fixture(t, 'Host win_gpu\n  HostName 192.0.2.10\nHost other backup\n  HostName other.org\n');
  const current = await store.list();
  await assert.rejects(store.save({ revision: current.revision, machine: machine({ alias: 'WIN_GPU' }) }), code('DUPLICATE_ALIAS'));
  await assert.rejects(edit(store, { alias: 'backup' }), code('DUPLICATE_ALIAS'));
});

test('duplicate aliases already in the file and duplicate managed directives are read-only', async (t) => {
  const { store } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\n IdentityFile one\n IdentityFile two\nHost same\n HostName one\nHost SAME\n HostName two\n');
  const current = await store.list();
  assert.ok(current.machines.every((row) => !row.editable));
  assert.match(current.machines[0].reason, /IdentityFile/);
  await assert.rejects(edit(store, { user: 'bob' }), code('READ_ONLY'));
});

test('complex Host patterns are read-only and unsafe aliases cannot be added or renamed', async (t) => {
  const { store } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\nHost build-* !build-safe\n User builder\nHost a b\n HostName other\n');
  const current = await store.list();
  assert.equal(current.machines[0].editable, true);
  assert.equal(current.machines[1].editable, false);
  assert.equal(current.machines[2].editable, false);
  await assert.rejects(store.save({ revision: current.revision, machine: machine({ alias: 'build-danger' }) }), code('READ_ONLY'));
  await assert.rejects(edit(store, { alias: 'build-danger' }), code('READ_ONLY'));
  const saved = await store.save({ revision: current.revision, machine: machine({ alias: 'build-safe' }) });
  assert.equal(saved.machines[0].alias, 'build-safe');
});

test('Include and Match are conservative file-wide read-only boundaries', async (t) => {
  for (const suffix of ['Include ~/.ssh/config.d/*\n', 'Match host win_gpu\n User conditional\n']) {
    const original = 'Host win_gpu\n HostName 192.0.2.10\n' + suffix;
    const { store, file } = await fixture(t, original);
    const current = await store.list();
    assert.ok(current.notes.length);
    assert.equal(current.writable, false);
    assert.equal(current.machines[0].editable, false);
    await assert.rejects(edit(store, { user: 'bob' }), code('READ_ONLY'));
    await assert.rejects(store.save({ revision: current.revision, machine: machine({ alias: 'new' }) }), code('READ_ONLY'));
    assert.equal(await fs.readFile(file, 'utf8'), original);
  }
});

test('empty optional fields remove only their directives and keep inline comments', async (t) => {
  const { store, file } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\n User alice # keep this\n Port 22\n IdentityFile /never/read\n ProxyJump jump\n Compression yes\n');
  const saved = await edit(store, { user: '', port: '', identityFile: '', proxyJump: '' });
  assert.equal(await fs.readFile(file, 'utf8'), 'Host win_gpu\n HostName 192.0.2.10\n # keep this\n Compression yes\n');
  for (const key of ['user', 'port', 'identityFile', 'proxyJump']) assert.equal(saved.machines[0][key], '');
});

test('quoted paths round-trip spaces, hashes, quotes and OpenSSH backslash escapes', async (t) => {
  const { store, file } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\n');
  const identityFile = '/home/alice/my keys/a#b"c\\d';
  const saved = await edit(store, { identityFile });
  assert.equal(saved.machines[0].identityFile, identityFile);
  assert.ok((await fs.readFile(file, 'utf8')).includes('IdentityFile "/home/alice/my keys/a#b\\"c\\\\d"'));
  const noOp = await edit(store);
  assert.equal(noOp.backup, null);
});

test('revision detects external modification and stale block ids cannot bypass it', async (t) => {
  const { store, file } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\n');
  const current = await store.list();
  const external = '# external edit\nHost win_gpu\n HostName 192.0.2.99\n';
  await fs.writeFile(file, external);
  await assert.rejects(store.save({ revision: current.revision, id: 'host:0', machine: machine() }), code('CONFLICT'));
  assert.equal(await fs.readFile(file, 'utf8'), external);
});

test('backup contains exact original text and backup/replacement modes are 0600', async (t) => {
  const original = '# original\r\nHost win_gpu\r\n HostName 192.0.2.10\r\n';
  const { store, file, dir } = await fixture(t, original);
  const saved = await edit(store, { user: 'bob' });
  assert.equal(await fs.readFile(saved.backup, 'utf8'), original);
  assert.equal((await fs.stat(saved.backup)).mode & 0o777, 0o600);
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  assert.equal((await fs.readdir(dir)).some((name) => name.endsWith('.tmp') || name.endsWith('.lock')), false);
});

test('no-op keeps config contents, inode, permissions, mtime and creates no backup', async (t) => {
  const original = 'Host win_gpu\n HostName 192.0.2.10\n User alice\n Port 22';
  const { store, file, dir } = await fixture(t, original);
  const before = await fs.stat(file);
  const saved = await edit(store);
  const after = await fs.stat(file);
  assert.equal(saved.backup, null);
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeMs, before.mtimeMs);
  assert.equal(after.mode, before.mode);
  assert.equal(await fs.readFile(file, 'utf8'), original);
  assert.deepEqual(await fs.readdir(dir), ['config']);
});

test('no-op remains fully read-only even when another writer owns the advisory lock', async (t) => {
  const { store, file, dir } = await fixture(t, 'Host win_gpu\n HostName 192.0.2.10\n User alice\n Port 22\n');
  const lock = path.join(dir, '.dsh-machine-manager.lock');
  await fs.writeFile(lock, 'other writer', { flag: 'wx', mode: 0o600 });
  const before = await fs.stat(dir);
  const saved = await edit(store);
  assert.equal(saved.backup, null);
  assert.equal((await fs.stat(dir)).mtimeMs, before.mtimeMs);
  assert.equal(await fs.readFile(lock, 'utf8'), 'other writer');
  assert.deepEqual((await fs.readdir(dir)).sort(), ['.dsh-machine-manager.lock', 'config']);
  assert.equal((await fs.stat(file)).mode & 0o777, 0o640);
});

test('UTF-8 BOM and missing final newline survive edits and exact backups', async (t) => {
  const original = '\uFEFFHost win_gpu\r\n HostName 192.0.2.10';
  const { store, file } = await fixture(t, original);
  const saved = await edit(store, { alias: 'gpu', hostname: '192.0.2.11' });
  assert.equal(await fs.readFile(file, 'utf8'), '\uFEFFHost gpu\r\n HostName 192.0.2.11');
  assert.equal(await fs.readFile(saved.backup, 'utf8'), original);
});

test('new hosts follow global prefix and precede existing blocks without changing prefix', async (t) => {
  const prefix = '# global\r\nServerAliveInterval 30\r\nUser global-user\r\n\r\n';
  const rest = 'Host old\r\n HostName old.example\r\n';
  const { store, file } = await fixture(t, prefix + rest);
  const current = await store.list();
  const saved = await store.save({ revision: current.revision, machine: machine() });
  const text = await fs.readFile(file, 'utf8');
  assert.ok(text.startsWith(prefix + 'Host win_gpu\r\n'));
  assert.ok(text.endsWith(rest));
  assert.ok(saved.notes.some((note) => note.includes('全局')));
});

test('strict fields reject newline injection, Host patterns, invalid ports and jump commands', async (t) => {
  const { store, file } = await fixture(t, '');
  const { revision } = await store.list();
  for (const change of [{ alias: '*' }, { alias: 'a b' }, { alias: '!x' }, { alias: 'x\nHost *' }, { hostname: 'host\nProxyCommand bad' }, { hostname: 'bad host' }, { user: 'a\rb' }, { identityFile: 'key\nInclude evil' }, { port: '0' }, { port: 65536 }, { port: '22 extra' }, { proxyJump: 'jump;touch /tmp/bad' }, { proxyJump: 'jump:0' }]) {
    await assert.rejects(store.save({ revision, machine: machine(change) }), code('INVALID_INPUT'));
  }
  assert.equal(await fs.readFile(file, 'utf8'), '');
});

test('file limits, symlinks, hardlinks, directories and invalid UTF-8 are rejected', async (t) => {
  const { dir, store, file } = await fixture(t, 'x'.repeat(256 * 1024 + 1));
  await assert.rejects(store.list(), code('TOO_LARGE'));
  await fs.writeFile(file, 'Host win_gpu\n HostName x\n');
  const sym = path.join(dir, 'symlink');
  await fs.symlink(file, sym);
  await assert.rejects(new MachineStore(sym).list(), code('FILE_TYPE'));
  const hard = path.join(dir, 'hardlink');
  await fs.link(file, hard);
  await assert.rejects(store.list(), code('FILE_TYPE'));
  await fs.unlink(hard);
  await assert.rejects(new MachineStore(dir).list(), code('FILE_TYPE'));
  await fs.writeFile(file, Buffer.from([0xff, 0xfe]));
  await assert.rejects(store.list(), code('INVALID_CONFIG'));
});

test('exclusive advisory lock refuses other writers and does not remove their lock', async (t) => {
  const { store, dir } = await fixture(t, '');
  const current = await store.list();
  const lock = path.join(dir, '.dsh-machine-manager.lock');
  await fs.writeFile(lock, 'someone else', { flag: 'wx', mode: 0o600 });
  await assert.rejects(store.save({ revision: current.revision, machine: machine() }), code('LOCKED'));
  assert.equal(await fs.readFile(lock, 'utf8'), 'someone else');
});

test('same-process saves serialize and the second stale save reports a conflict', async (t) => {
  const { store } = await fixture(t, '');
  const current = await store.list();
  const saved = await Promise.allSettled([
    store.save({ revision: current.revision, machine: machine() }),
    store.save({ revision: current.revision, machine: machine({ alias: 'other' }) }),
  ]);
  assert.equal(saved[0].status, 'fulfilled');
  assert.equal(saved[1].status, 'rejected');
  assert.equal(saved[1].reason.code, 'CONFLICT');
  assert.deepEqual((await store.list()).machines.map((row) => row.alias), ['win_gpu']);
});

test('all fixtures explicitly use isolated temporary paths, never the default SSH config', async (t) => {
  const { store, file } = await fixture(t, '');
  assert.equal(store.file, file);
  assert.notEqual(store.file, path.join(os.homedir(), '.ssh', 'config'));
  assert.ok(store.file.startsWith(os.tmpdir()));
});

test('editing a Host without HostName preserves SSH inheritance and new hosts still require an address', async t => {
  const { store, file } = await fixture(t, 'Host _prod\n User old\n');
  const before = await store.list();
  assert.equal(before.machines[0].editable, true);
  const saved = await edit(store, { user: 'new' });
  assert.equal(saved.machines[0].hostname, '');
  assert.equal(await fs.readFile(file, 'utf8'), 'Host _prod\n User new\n');
  await assert.rejects(store.save({ revision: saved.revision, machine: machine({ alias: 'new', hostname: '' }) }), code('INVALID_INPUT'));
});
