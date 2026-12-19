import { homedir } from 'node:os';
import { join } from 'node:path';
import { MachineStore } from './ssh-store.js';

export const name = 'local-machine-manager';
export const inject = ['webServer', 'tools', 'approval', 'sandboxPolicy'];
export const ENDPOINT = '/api/local-machine-manager';

// Both the authenticated page and the agent tool use this same operation layer.
export class MachineManager {
  constructor(file = join(homedir(), '.ssh', 'config')) {
    this.store = new MachineStore(file);
  }
  list() { return this.store.list(); }
  save(input) { return this.store.save(input); }
}

function reply(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}

function failure(error) {
  return { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Operation failed.' };
}

export function createHandler(manager) {
  return async (req, res, peer) => {
    if (peer?.principal?.kind !== 'owner') return reply(res, 403, { error: { code: 'FORBIDDEN', message: 'Owner access required.' } });
    // A custom header prevents cross-site form POSTs. The Host also authenticates
    // this route and applies its own Host and Origin admission checks.
    if (req.headers['x-dsh-machine-manager'] !== '1') return reply(res, 403, { error: { code: 'FORBIDDEN', message: 'Missing request header.' } });
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        return reply(res, 403, { error: { code: 'FORBIDDEN', message: 'Cross-origin request refused.' } });
      }
      if (req.method === 'GET') return reply(res, 200, await manager.list());
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return reply(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Use GET or POST.' } });
      }
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
        return reply(res, 415, { error: { code: 'INVALID_INPUT', message: 'JSON body required.' } });
      }
      let bytes = 0;
      const chunks = [];
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 16384) return reply(res, 413, { error: { code: 'INVALID_INPUT', message: 'Request is too large.' } });
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return reply(res, 400, { error: { code: 'INVALID_INPUT', message: 'Invalid JSON.' } }); }
      if (!input || typeof input !== 'object' || Array.isArray(input) || !input.machine || typeof input.machine !== 'object') {
        return reply(res, 400, { error: { code: 'INVALID_INPUT', message: 'A machine and revision are required.' } });
      }
      return reply(res, 200, await manager.save(input));
    } catch (error) {
      const problem = failure(error);
      return reply(res, /CONFLICT|BUSY|LOCK/.test(problem.code) ? 409 : 400, { error: problem });
    }
  };
}

export function apply(ctx) {
  const manager = new MachineManager();
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: ENDPOINT, auth: 'required', handler: createHandler(manager) }));
  ctx.effect(() => ctx.tools.register(createTool(manager, ctx.approval, ctx.sandboxPolicy)));
}

export function createTool(manager, approval, sandboxPolicy) {
  const fields = Object.fromEntries(['alias', 'hostname', 'user', 'port', 'identityFile', 'proxyJump'].map(key => [key, { type: 'string' }]));
  return {
    name: 'manage_ssh_machines',
    description: 'List, add or edit the local SSH machines shown in DSH. List first to obtain the revision and machine id. Saves require full access or authorization for this call, create a backup and preserve other SSH options. Does not connect to machines or read private keys.',
    host: 'independent',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['list', 'save'] },
        revision: { type: 'string', description: 'Revision from the latest list, required for save.' },
        id: { type: 'string', description: 'Existing machine id for editing; omit to add.' },
        machine: { type: 'object', properties: fields, required: ['alias', 'hostname', 'user', 'port', 'identityFile', 'proxyJump'], additionalProperties: false, description: 'Complete form. Optional values may be empty strings. Port is a string from 1 to 65535 or empty for the SSH default.' },
      }, required: ['action'],
    },
    output: { schema: { type: 'object' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
    async execute(args, exec) {
      if (args?.action === 'list') return manager.list();
      if (args?.action !== 'save') throw new Error('Unknown action.');
      if (!exec.agent) throw new Error('Saving requires an active agent and authorization.');
      const policy = sandboxPolicy?.resolve({ session: exec.agent.session });
      if (policy?.mode !== 'danger-full-access') {
        const outcome = await approval.request({
          agent: exec.agent, toolName: 'manage_ssh_machines', callId: exec.callId, signal: exec.signal,
          reason: `Save SSH machine ${args.machine?.alias || ''} to ${manager.store.file}.`,
          displayReason: {
            en: 'Update local SSH machine configuration. A backup is created before saving.',
            zh: '更新本机 SSH 机器配置，保存前会创建备份。',
          },
        });
        if (outcome !== 'allowed-once') throw new Error(`SSH configuration save was not authorized: ${outcome}.`);
      }
      exec.signal.throwIfAborted();
      return manager.save({ revision: args.revision, id: args.id, machine: args.machine });
    },
  };
}
