import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomBytes } from 'node:crypto';

const MAX_BYTES = 256 * 1024;
const FIELDS = ['hostname', 'user', 'port', 'identityFile', 'proxyJump'];
const KEYWORDS = { hostname: 'HostName', user: 'User', port: 'Port', identityFile: 'IdentityFile', proxyJump: 'ProxyJump' };
const FIELD_BY_KEY = Object.fromEntries(FIELDS.map((field) => [KEYWORDS[field].toLowerCase(), field]));
const queues = new Map();

export class MachineError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'MachineError';
    this.code = code;
  }
}

const fail = (code, message) => { throw new MachineError(code, message); };
const digest = (text, exists) => createHash('sha256').update(exists ? 'file\0' : 'missing\0').update(text).digest('hex');
const sameFile = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;
const nonce = () => randomBytes(10).toString('hex');

// This lexer deliberately handles only one physical line. Unsupported or
// ambiguous syntax is displayed, never rewritten as if it were simple syntax.
function lex(raw) {
  const tokens = [];
  let token = '', active = false, quote = false, end = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      if (i + 1 === raw.length) return { tokens, valid: false, suffix: '' };
      token += raw[++i];
      active = true;
      end = i + 1;
    } else if (ch === '"') {
      quote = !quote;
      active = true;
      end = i + 1;
    } else if (!quote && ch === '#') {
      if (active) tokens.push(token);
      return { tokens, valid: true, suffix: raw.slice(end) };
    } else if (!quote && /[ \t]/.test(ch)) {
      if (active) { tokens.push(token); token = ''; active = false; }
    } else {
      token += ch;
      active = true;
      end = i + 1;
    }
  }
  if (active) tokens.push(token);
  return { tokens, valid: !quote, suffix: raw.slice(end) };
}

function directive(content) {
  const match = /^([ \t]*)([A-Za-z][A-Za-z0-9]*)([ \t]*=[ \t]*|[ \t]+)(.*)$/.exec(content);
  if (match) return { indent: match[1], keyword: match[2], key: match[2].toLowerCase(), prefix: match[1] + match[2] + match[3], ...lex(match[4]) };
  const bare = /^[ \t]*(Host|Match|Include)[ \t]*$/i.exec(content);
  return bare ? { indent: '', keyword: bare[1], key: bare[1].toLowerCase(), prefix: bare[1] + ' ', tokens: [], valid: false, suffix: '' } : null;
}

function parse(text) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  if (bom) text = text.slice(1);
  const lines = [];
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (const match of text.matchAll(pattern)) {
    if (!match[0]) continue;
    const content = match[1];
    lines.push({ content, eol: match[2], directive: directive(content) });
  }
  const eol = lines.find((line) => line.eol)?.eol || '\n';
  const blocks = [], notes = [];
  let current = null, hasInclude = false, hasMatch = false;
  for (let i = 0; i < lines.length; i++) {
    const d = lines[i].directive;
    if (!d) continue;
    if (d.key === 'include') hasInclude = true;
    if (d.key === 'host' || d.key === 'match') {
      if (current) current.end = i;
      current = null;
      if (d.key === 'match') { hasMatch = true; continue; }
      current = { id: `host:${blocks.length}`, start: i, end: lines.length, header: d, entries: {}, reasons: [] };
      blocks.push(current);
    } else if (current && FIELD_BY_KEY[d.key]) {
      const field = FIELD_BY_KEY[d.key];
      (current.entries[field] ||= []).push({ index: i, ...d });
    }
  }
  if (hasInclude) notes.push('配置含 Include，无法安全解析外部配置；整个文件只读。');
  if (hasMatch) notes.push('配置含 Match 条件，无法保证修改后的条件语义；整个文件只读。');
  const firstBoundary = lines.findIndex((line) => ['host', 'match'].includes(line.directive?.key));
  if (lines.slice(0, firstBoundary < 0 ? lines.length : firstBoundary).some((line) => FIELD_BY_KEY[line.directive?.key])) {
    notes.push('全局前缀中的 SSH 选项原样保留；这里只显示 Host 块内字段，不计算 SSH 最终生效值。');
  }
  for (const block of blocks) {
    const aliases = block.header.tokens;
    if (!block.header.valid || aliases.length !== 1 || !validAlias(aliases[0])) block.reasons.push('仅支持编辑单个具体 Host；多别名、通配或否定模式只读。');
    for (const field of FIELDS) {
      const entries = block.entries[field] || [];
      if (entries.length > 1) block.reasons.push(`${KEYWORDS[field]} 出现多次，保留原始配置并只读。`);
      if (entries.some((entry) => !entry.valid || entry.tokens.length !== 1)) block.reasons.push(`${KEYWORDS[field]} 的语法不受支持。`);
    }
    if (hasInclude) block.reasons.push('文件含 Include。');
    if (hasMatch) block.reasons.push('文件含 Match。');
    block.machine = { id: block.id, alias: aliases.join(' '), ...Object.fromEntries(FIELDS.map((field) => [field, block.entries[field]?.[0]?.tokens.join(' ') || ''])), editable: block.reasons.length === 0, reason: block.reasons.join(' ') };
  }
  // Duplicate concrete aliases are unsafe even when they occur in separate blocks.
  for (const block of blocks) {
    const alias = block.header.tokens[0];
    if (block.header.tokens.length === 1 && validAlias(alias) && blocks.some((other) => other !== block && other.header.tokens.some((value) => value.toLowerCase() === alias.toLowerCase()))) {
      block.machine.editable = false;
      block.machine.reason += `${block.machine.reason ? ' ' : ''}Host 别名重复。`;
    }
  }
  if (blocks.some((block) => !block.machine.editable) && !hasInclude && !hasMatch) notes.push('复杂或重复的 Host 块以只读方式显示，其他配置和注释会原样保留。');
  return { bom, lines, eol, blocks, notes, hasInclude, hasMatch, firstBoundary };
}

function validAlias(value) { return typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/.test(value); }

function validate(input, allowEmptyHostname = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_INPUT', 'machine 必须是对象。');
  if (Object.keys(input).some((key) => !['alias', ...FIELDS].includes(key))) fail('INVALID_INPUT', 'machine 包含未知字段。');
  const machine = {};
  for (const field of ['alias', ...FIELDS]) {
    const value = field === 'port' && typeof input[field] === 'number' ? String(input[field]) : input[field] ?? '';
    if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value) || value.length > 4096) fail('INVALID_INPUT', `${field} 包含无效字符或过长。`);
    machine[field] = value;
  }
  if (!validAlias(machine.alias)) fail('INVALID_INPUT', 'alias 只能包含字母、数字、下划线、点和短横线，不能使用 Host 模式。');
  if (!(allowEmptyHostname && machine.hostname === '') && !/^[A-Za-z0-9_\[\]:%.][A-Za-z0-9_.:%\[\]-]*$/.test(machine.hostname)) fail('INVALID_INPUT', 'hostname 必须是有效的主机名、IP 地址或 SSH token。');
  if (machine.user && !/^[A-Za-z0-9_.@\\-]+$/.test(machine.user)) fail('INVALID_INPUT', 'user 包含无效字符。');
  if (machine.port && (!/^\d{1,5}$/.test(machine.port) || Number(machine.port) < 1 || Number(machine.port) > 65535)) fail('INVALID_INPUT', 'port 必须在 1 到 65535 之间。');
  if (machine.proxyJump && machine.proxyJump !== 'none') {
    for (const jump of machine.proxyJump.split(',')) {
      const match = /^(?:[A-Za-z0-9_.%\\-]+@)?(?:\[[A-Fa-f0-9:.%]+\]|[A-Za-z0-9_.%][A-Za-z0-9_.%-]*)(?::(\d{1,5}))?$/.exec(jump);
      if (!match || (match[1] && (Number(match[1]) < 1 || Number(match[1]) > 65535))) fail('INVALID_INPUT', 'proxyJump 必须是逗号分隔的 SSH 跳板地址。');
    }
  }
  return machine;
}

function quote(value, field) {
  if (field === 'identityFile' || /[ \t"\\#]/.test(value)) return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  return value;
}

function matchesPattern(alias, raw) {
  const pattern = raw.startsWith('!') ? raw.slice(1) : raw;
  const regex = '^' + [...pattern].map((ch) => ch === '*' ? '.*' : ch === '?' ? '.' : ch.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('') + '$';
  return new RegExp(regex, 'i').test(alias);
}

function render(doc, machine, id) {
  if (doc.hasInclude || doc.hasMatch) fail('READ_ONLY', '包含 Include 或 Match 的配置暂不支持安全保存。');
  const target = id == null ? null : doc.blocks.find((block) => block.id === id);
  if (id != null && !target) fail('NOT_FOUND', '目标 Host 块不存在，请重新加载。');
  if (target && !target.machine.editable) fail('READ_ONLY', target.machine.reason);
  const changedAlias = !target || target.machine.alias.toLowerCase() !== machine.alias.toLowerCase();
  for (const block of doc.blocks) {
    if (block === target) continue;
    if (block.header.tokens.some((alias) => alias.toLowerCase() === machine.alias.toLowerCase())) fail('DUPLICATE_ALIAS', '该 Host 别名已经存在。');
    if (changedAlias && !block.machine.editable && block.header.tokens.some((alias) => /[*?!]/.test(alias))) {
      const positive = block.header.tokens.filter((alias) => !alias.startsWith('!'));
      const negative = block.header.tokens.filter((alias) => alias.startsWith('!'));
      if (positive.some((alias) => matchesPattern(machine.alias, alias)) && !negative.some((alias) => matchesPattern(machine.alias, alias))) fail('READ_ONLY', '新增或更名后的别名匹配已有复杂 Host 模式，请手工审阅 SSH 配置。');
    }
  }
  const lines = doc.lines.map((line) => ({ ...line }));
  if (!target) {
    const at = doc.firstBoundary < 0 ? lines.length : doc.firstBoundary;
    if (at > 0 && !lines[at - 1].eol) lines[at - 1].eol = doc.eol;
    const added = [{ content: `Host ${machine.alias}`, eol: doc.eol }];
    for (const field of FIELDS) if (machine[field]) added.push({ content: `  ${KEYWORDS[field]} ${quote(machine[field], field)}`, eol: doc.eol });
    added.push({ content: '', eol: doc.eol });
    lines.splice(at, 0, ...added);
  } else {
    const header = lines[target.start];
    if (target.machine.alias !== machine.alias) header.content = target.header.prefix + machine.alias + target.header.suffix;
    const insert = [];
    for (const field of FIELDS) {
      if (target.machine[field] === machine[field]) continue;
      const entry = target.entries[field]?.[0];
      if (entry) {
        if (machine[field]) lines[entry.index].content = entry.prefix + quote(machine[field], field) + entry.suffix;
        else if (entry.suffix.trimStart().startsWith('#')) lines[entry.index].content = entry.indent + entry.suffix.trimStart();
        else lines[entry.index] = null;
      } else if (machine[field]) insert.push({ content: `  ${KEYWORDS[field]} ${quote(machine[field], field)}`, eol: doc.eol });
    }
    if (insert.length) {
      if (!header.eol) header.eol = doc.eol;
      lines.splice(target.start + 1, 0, ...insert);
    }
  }
  return doc.bom + lines.filter(Boolean).map((line) => line.content + line.eol).join('');
}

async function inspectFile(file) {
  let handle;
  try {
    const before = await fs.lstat(file);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1) fail('FILE_TYPE', '配置必须是无硬链接的普通文件，不能是符号链接。');
    if (before.size > MAX_BYTES) fail('TOO_LARGE', 'SSH 配置不能超过 256 KiB。');
    handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || !sameFile(before, stat)) fail('FILE_TYPE', '配置文件在读取期间发生变化。');
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const result = await handle.read(buffer, length, buffer.length - length, length);
      if (!result.bytesRead) break;
      length += result.bytesRead;
    }
    if (length > MAX_BYTES) fail('TOO_LARGE', 'SSH 配置不能超过 256 KiB。');
    const after = await handle.stat();
    const named = await fs.lstat(file);
    if (!sameFile(stat, named) || named.nlink !== 1 || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs || named.mtimeMs !== after.mtimeMs || named.ctimeMs !== after.ctimeMs) fail('CONFLICT', '读取期间配置被其他程序修改，请重新加载。');
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, length)); }
    catch { fail('INVALID_CONFIG', '配置不是有效 UTF-8，不能安全保存。'); }
    return { text, exists: true, stat: after, revision: digest(text, true) };
  } catch (error) {
    if (error.code === 'ENOENT' && !handle) return { text: '', exists: false, stat: null, revision: digest('', false) };
    if (error.code === 'ELOOP') fail('FILE_TYPE', '配置不能是符号链接。');
    throw error;
  } finally { await handle?.close(); }
}

function result(file, snapshot) {
  const doc = parse(snapshot.text);
  return { file, revision: snapshot.revision, writable: !doc.hasInclude && !doc.hasMatch, machines: doc.blocks.map((block) => block.machine), notes: doc.notes };
}

async function exclusiveFile(file, text) {
  const handle = await fs.open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
  try {
    await handle.chmod(0o600);
    await handle.writeFile(text, 'utf8');
    await handle.sync();
    return await handle.stat();
  } finally { await handle.close(); }
}

/** Local SSH-config editor. It never connects to SSH or opens IdentityFile paths. */
export class MachineStore {
  constructor(file = path.join(os.homedir(), '.ssh', 'config')) {
    if (typeof file !== 'string' || !file || file.includes('\0')) fail('INVALID_INPUT', 'file 必须是配置文件路径。');
    this.file = path.resolve(file.startsWith('~/') ? path.join(os.homedir(), file.slice(2)) : file);
  }

  async list() {
    try { return result(this.file, await inspectFile(this.file)); }
    catch (error) { throw this.#error(error); }
  }

  async save(input) {
    if (!input || typeof input.revision !== 'string') fail('INVALID_INPUT', '保存必须包含读取时的 revision。');
    if (input.id != null && typeof input.id !== 'string') fail('INVALID_INPUT', 'id 必须是 Host 块标识。');
    const machine = validate(input.machine, input.id != null);
    const preceding = queues.get(this.file) || Promise.resolve();
    const work = preceding.catch(() => {}).then(() => this.#save(input, machine));
    queues.set(this.file, work);
    try { return await work; }
    catch (error) { throw this.#error(error); }
    finally { if (queues.get(this.file) === work) queues.delete(this.file); }
  }

  #error(error) {
    return error instanceof MachineError ? error : new MachineError('IO_ERROR', `SSH 配置读写失败：${error.message}`, { cause: error });
  }

  async #save(input, machine) {
    // A true no-op performs reads only: no mkdir, lock, backup, temp or chmod.
    const initial = await inspectFile(this.file);
    if (initial.revision !== input.revision) fail('CONFLICT', 'SSH 配置已被其他程序修改，请重新加载后保存。');
    if (render(parse(initial.text), machine, input.id) === initial.text) return { ...result(this.file, initial), backup: null };
    const dir = path.dirname(this.file);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const lockPath = path.join(dir, '.dsh-machine-manager.lock');
    let lock, lockStat, temp;
    try {
      try {
        lock = await fs.open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
        lockStat = await lock.stat();
      } catch (error) {
        if (['EEXIST', 'ELOOP'].includes(error.code)) fail('LOCKED', '另一个机器管理写入正在进行，或有遗留锁；请稍后重试并手动检查锁。');
        throw error;
      }
      const before = await inspectFile(this.file);
      if (before.revision !== input.revision) fail('CONFLICT', 'SSH 配置已被其他程序修改，请重新加载后保存。');
      const text = render(parse(before.text), machine, input.id);
      if (text === before.text) return { ...result(this.file, before), backup: null };
      if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) fail('TOO_LARGE', '保存后的 SSH 配置不能超过 256 KiB。');
      temp = path.join(dir, `.${path.basename(this.file)}.dsh-${nonce()}.tmp`);
      const tempStat = await exclusiveFile(temp, text);
      let backup = null;
      if (before.exists) {
        backup = `${this.file}.dsh-backup-${Date.now()}-${nonce()}`;
        await exclusiveFile(backup, before.text);
      }
      const current = await inspectFile(this.file);
      if (current.revision !== before.revision || current.exists !== before.exists || (before.exists && !sameFile(current.stat, before.stat))) fail('CONFLICT', '保存前配置被其他程序修改，未替换原文件。');
      // rename is atomic. The advisory lock serializes our writers; an external
      // editor that ignores it still has an unavoidable check/rename race.
      await fs.rename(temp, this.file);
      temp = null;
      const after = await inspectFile(this.file);
      if (after.revision !== digest(text, true) || !sameFile(after.stat, tempStat)) fail('CONFLICT', '替换后检测到外部并发修改，请重新加载并检查备份。');
      return { ...result(this.file, after), backup };
    } finally {
      if (temp) await fs.unlink(temp).catch(() => {});
      if (lock) {
        await lock.close();
        const currentLock = await fs.lstat(lockPath).catch(() => null);
        if (sameFile(currentLock, lockStat)) await fs.unlink(lockPath).catch(() => {});
      }
    }
  }
}
