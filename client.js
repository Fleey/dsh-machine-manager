window.__ModuleLoader__.load({
  id: 'dsh-machine-manager',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useSyncExternalStore } = React;
    const panel = 'local-machine-manager';
    const blank = () => ({ alias: '', hostname: '', user: '', port: '', identityFile: '', proxyJump: '' });
    const fromMachine = machine => Object.fromEntries(Object.keys(blank()).map(key => [key, String(machine?.[key] ?? '')]));
    const en = {
      title: 'Machine manager', subtitle: 'Add and update the SSH machines available in DSH.',
      new: 'Add machine', refresh: 'Refresh', search: 'Search machines', loading: 'Reading configuration…',
      count: '{count} machines', empty: 'No SSH machines yet', emptyHint: 'Select “Add machine” to save your first SSH host.',
      noResults: 'No matching machines', edit: 'Edit machine', create: 'New machine',
      alias: 'Machine name', hostname: 'IP address or hostname', user: 'SSH user', port: 'SSH port',
      identityFile: 'Private key path', proxyJump: 'Jump host', optional: 'Optional',
      aliasHint: 'SSH Host alias. Use letters, numbers, underscores, dots or hyphens.',
      keyHint: 'Enter a path such as ~/.ssh/id_ed25519, or choose the private key file. Only its path is used.',
      chooseFile: 'Choose file', chooseKey: 'Choose private key file',
      pickerUnavailable: 'File selection requires the DSH desktop path bridge. In a browser, enter the full path on the computer running DSH.',
      pickerFailed: 'Unable to obtain the full file path. Enter the path manually.',
      pickerHint: 'Choose the private key file, not its .pub public key. On macOS, use ⌘⇧G in the dialog to open ~/.ssh/.',
      portHint: 'Leave empty to use your SSH configuration (normally 22).',
      userHint: 'Leave empty to inherit your SSH defaults.', jumpHint: 'For example bastion or user@bastion:22.',
      hostnameHint: 'Required for a new machine. For an existing machine, leave empty to inherit SSH defaults or use its Host name.',
      save: 'Save machine', saving: 'Saving…', cancel: 'Cancel', saved: 'SSH configuration saved.',
      workspaceHint: 'In DSH 0.4 with Host enabled, select “Add a folder on another machine” next to Workspaces in the sidebar.',
      nextConnection: 'Connection changes apply to the next SSH connection. Existing connections may keep their previous settings.',
      backup: 'Backup', source: 'Configuration file', privacy: 'The form updates SSH configuration only. It does not connect to the machine.',
      readonly: 'Read only', readonlyHint: 'This block uses advanced SSH syntax and is protected from form editing.',
      advanced: 'Advanced configuration detected. Some blocks may be read only.', details: 'Show configuration notes',
      reload: 'Reload configuration', conflict: 'The configuration changed outside this page. Your draft is kept. Reload the configuration before editing again.',
      discard: 'Discard unsaved changes and reload or switch machines?',
      loadFailed: 'Unable to read SSH configuration.', saveFailed: 'Unable to save the machine.', retry: 'Retry',
      required: 'Machine name and address are required.', invalidAlias: 'Use a name beginning with a letter, number or underscore, followed by letters, numbers, dots, underscores or hyphens.',
      invalidPort: 'Port must be an integer from 1 to 65535.', invalidLine: 'Fields cannot contain line breaks or control characters.',
      review: 'Other SSH options and comments in this block are preserved.', noSelection: 'Select a machine to edit, or add a new one.',
      optionalPlaceholder: 'Use SSH defaults', noChange: 'No changes to save.',
      fileReadonly: 'This configuration is read only because it uses Include or Match. Edit it in a text editor, then refresh this page.',
      uncertain: 'The save response was interrupted. The configuration may already have been saved. Your draft is kept; reload to check the actual result.',
      diagnostics: 'Technical details',
      error_INVALID_INPUT: 'Check the machine fields and try again.', error_DUPLICATE_ALIAS: 'This machine name already exists. Choose another name.',
      error_READ_ONLY: 'This change involves advanced SSH configuration and cannot be saved by the form.', error_NOT_FOUND: 'This machine no longer exists. Reload the configuration.',
      error_FILE_TYPE: 'The configuration must be a regular file without symbolic or hard links.', error_TOO_LARGE: 'The configuration exceeds the supported size of 256 KiB.',
      error_INVALID_CONFIG: 'The configuration cannot be read safely.', error_LOCKED: 'Another save may be running. Try again later; a leftover lock requires manual inspection.',
      error_IO_ERROR: 'Unable to access the configuration file. Check its file permissions.', error_FORBIDDEN: 'This page requires the DSH owner connection.',
    };
    const zh = {
      title: '机器管理', subtitle: '新增和更新 DSH 可用的 SSH 机器。',
      new: '新增机器', refresh: '刷新', search: '搜索机器', loading: '正在读取配置…',
      count: '{count} 台机器', empty: '还没有 SSH 机器', emptyHint: '点击“新增机器”添加第一台 SSH 机器。',
      noResults: '没有匹配的机器', edit: '编辑机器', create: '新增机器',
      alias: '机器名称', hostname: 'IP 地址或主机名', user: 'SSH 用户', port: 'SSH 端口',
      identityFile: '私钥文件路径', proxyJump: '跳板机', optional: '选填',
      aliasHint: 'SSH Host 别名，可使用字母、数字、下划线、点和连字符。',
      keyHint: '输入路径（如 ~/.ssh/id_ed25519），或选择私钥文件。插件只使用文件路径。',
      chooseFile: '选择文件', chooseKey: '选择私钥文件',
      pickerUnavailable: '文件选择需要 DSH 桌面端的路径接口。在浏览器中，请手动填写运行 DSH 的机器上的完整路径。',
      pickerFailed: '无法获取所选文件的完整路径，请手动填写。',
      pickerHint: '请选择私钥文件，而非 .pub 公钥。macOS 可在文件对话框中按 ⌘⇧G，输入 ~/.ssh/。',
      portHint: '留空时使用 SSH 配置的默认值，通常为 22。', userHint: '留空时沿用 SSH 默认用户。',
      jumpHint: '例如 bastion 或 user@bastion:22。',
      hostnameHint: '新增时必填。编辑已有机器时可留空，沿用 SSH 默认配置或 Host 名称。',
      save: '保存机器', saving: '正在保存…', cancel: '取消', saved: 'SSH 配置已保存。',
      workspaceHint: '在 DSH 0.4 中启用“主机”后，可在侧栏“工作区”旁选择“添加其他机器上的文件夹”。',
      nextConnection: '连接参数在下次建立 SSH 连接时生效，已有连接可能继续使用原参数。',
      backup: '备份文件', source: '配置文件', privacy: '此表单只更新 SSH 配置，保存不会连接远程机器。',
      readonly: '只读', readonlyHint: '此配置块使用复杂 SSH 语法，已保护为只读，请使用文本编辑器修改。',
      advanced: '检测到复杂 SSH 配置，部分配置可能为只读。', details: '查看配置说明',
      reload: '重新载入配置', conflict: '配置文件已被其他程序修改，当前草稿已保留。请重新载入配置后再编辑。',
      discard: '放弃未保存的修改，重新载入或切换机器？',
      loadFailed: '无法读取 SSH 配置。', saveFailed: '保存机器失败。', retry: '重试',
      required: '请填写机器名称和 IP 地址或主机名。', invalidAlias: '名称须以字母、数字或下划线开头，其余可使用字母、数字、点、下划线和连字符。',
      invalidPort: '端口必须是 1 到 65535 之间的整数。', invalidLine: '字段不能包含换行或控制字符。',
      review: '此配置块中的其他 SSH 选项和注释会保留。', noSelection: '选择一台机器开始编辑，或新增机器。',
      optionalPlaceholder: '沿用 SSH 默认值', noChange: '没有需要保存的修改。',
      fileReadonly: '此配置包含 Include 或 Match，整个文件已保护为只读。请使用文本编辑器修改，然后刷新此页面。',
      uncertain: '保存响应中断，配置可能已经保存。草稿已保留，请重新载入以确认实际结果。',
      diagnostics: '技术详情',
      error_INVALID_INPUT: '请检查机器字段后重试。', error_DUPLICATE_ALIAS: '机器名称已存在，请使用其他名称。',
      error_READ_ONLY: '此修改涉及复杂 SSH 配置，无法通过表单保存。', error_NOT_FOUND: '此机器已不存在，请重新载入配置。',
      error_FILE_TYPE: '配置必须是普通文件，不能使用符号链接或硬链接。', error_TOO_LARGE: '配置文件超过了支持的 256 KiB 大小。',
      error_INVALID_CONFIG: '无法安全读取此配置。', error_LOCKED: '可能有其他保存操作正在进行，请稍后重试；遗留锁需要手动检查。',
      error_IO_ERROR: '无法访问配置文件，请检查文件权限。', error_FORBIDDEN: '请使用 DSH 所有者连接打开此页面。',
    };
    const css = [
      '.dsh-mm{box-sizing:border-box;height:100%;min-height:0;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.6;padding:28px clamp(20px,4vw,48px) 48px}',
      '.dsh-mm *{box-sizing:border-box}.dsh-mm-inner{max-width:960px;margin:0 auto}.dsh-mm h1{font-size:24px;line-height:1.4;margin:0 0 6px;font-weight:600}.dsh-mm h2{font-size:17px;margin:0;font-weight:600}',
      '.dsh-mm p{margin:0}.dsh-mm-muted{color:var(--dsw-alias-label-secondary);font-size:13px}.dsh-mm-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:24px 0 16px}.dsh-mm-spacer{flex:1}',
      '.dsh-mm button{font:inherit;line-height:22px;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);padding:6px 14px;min-height:36px}.dsh-mm button:disabled{opacity:.5;cursor:not-allowed}.dsh-mm button:focus-visible,.dsh-mm input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dsh-mm button.dsh-mm-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}.dsh-mm-layout{display:grid;grid-template-columns:minmax(190px,280px) minmax(0,1fr);gap:24px;align-items:start}',
      '.dsh-mm-list{display:flex;flex-direction:column;gap:8px;min-width:0}.dsh-mm-list>button{text-align:left;padding:12px;min-width:0;width:100%;background:var(--dsw-alias-bg-base)}.dsh-mm-list>button[aria-pressed=true]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}',
      '.dsh-mm-alias{display:flex;align-items:center;gap:8px;font-weight:500;overflow-wrap:anywhere}.dsh-mm-address{display:block;font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}.dsh-mm-badge{font-size:11px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;font-weight:400}',
      '.dsh-mm-form{padding:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;min-width:0}.dsh-mm-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}.dsh-mm-field{display:flex;flex-direction:column;gap:6px;min-width:0}.dsh-mm-wide{grid-column:1/-1}.dsh-mm-label{font-weight:500;display:flex;gap:6px;align-items:baseline}.dsh-mm-optional{font-size:12px;font-weight:400;color:var(--dsw-alias-label-secondary)}',
      '.dsh-mm input{font:inherit;font-size:14px;line-height:22px;height:36px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);min-width:0;width:100%}.dsh-mm input::placeholder{color:var(--dsw-alias-label-secondary)}.dsh-mm input:disabled{opacity:.6}.dsh-mm-search{max-width:280px}',
      '.dsh-mm-input-row{display:flex;align-items:center;gap:8px;min-width:0}.dsh-mm-input-row>input{flex:1;min-width:0;width:0}.dsh-mm-input-row>button{flex:none}',
      '.dsh-mm-help{font-size:12px;color:var(--dsw-alias-label-secondary)}.dsh-mm-footer{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:20px}.dsh-mm-file{margin-top:24px;font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}.dsh-mm code{font-family:ui-monospace,monospace;font-size:12px;overflow-wrap:anywhere}',
      '.dsh-mm-notice{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 14px;margin:12px 0;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.dsh-mm-error{color:var(--dsw-alias-state-error-primary)}.dsh-mm-success{color:var(--dsw-alias-state-success-primary)}.dsh-mm-empty{padding:32px 16px;text-align:center;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px}.dsh-mm details{margin:12px 0}.dsh-mm summary{cursor:pointer}.dsh-mm ul{padding-left:20px}.dsh-mm-progress{height:3px;margin:12px 0;background:var(--dsw-alias-bg-layer-2);overflow:hidden;border-radius:2px}.dsh-mm-progress:after{content:"";display:block;height:100%;width:35%;background:var(--dsw-alias-brand-primary);animation:dsh-mm-loading 1s ease-in-out infinite alternate}',
      '@keyframes dsh-mm-loading{from{transform:translateX(0)}to{transform:translateX(185%)}}@media(prefers-reduced-motion:reduce){.dsh-mm-progress:after{animation:none;width:100%}}@media(max-width:850px){.dsh-mm-layout{grid-template-columns:1fr}.dsh-mm-list{max-height:280px;overflow:auto}.dsh-mm-fields{grid-template-columns:1fr}}@media(pointer:coarse){.dsh-mm input{font-size:16px}}@media(hover:hover){.dsh-mm button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}}',
    ].join('\n');

    function Icon({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true },
        h('rect', { x: 3, y: 3, width: 18, height: 7, rx: 2 }), h('rect', { x: 3, y: 14, width: 18, height: 7, rx: 2 }),
        h('path', { d: 'M7 6.5h.01M7 17.5h.01M12 6.5h5M12 17.5h5M12 10v4', strokeLinecap: 'round' }));
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('localMachineManager', { en, zh }));
        const t = ctx.locale.bind('localMachineManager');
        // Keep an unfinished form while the person visits Chat or another panel.
        const pageState = { snapshot: null, selected: null, draft: null, original: null, query: '', saving: false, error: null, success: null };
        const saveListeners = new Set();
        function MachinePage() {
          useSyncExternalStore(fn => ctx.locale.subscribe(fn), () => ctx.locale.getSnapshot());
          const [snapshot, setSnapshot] = useState(pageState.snapshot);
          const [selected, setSelected] = useState(pageState.selected);
          const [draft, setDraft] = useState(pageState.draft);
          const [original, setOriginal] = useState(pageState.original);
          const [query, setQuery] = useState(pageState.query);
          const [pending, setPending] = useState(pageState.saving);
          const [error, setError] = useState(pageState.error);
          const [success, setSuccess] = useState(pageState.success);
          const [invalidField, setInvalidField] = useState(null);
          const [filePickerError, setFilePickerError] = useState(null);
          const fileInput = useRef(null);
          const requests = useRef(new Map());
          const inputs = useRef({});
          const alive = useRef(true);
          const dirty = draft && JSON.stringify(draft) !== JSON.stringify(original);
          const current = snapshot?.machines.find(machine => machine.id === selected);
          const readonly = current?.editable === false || snapshot?.writable === false;
          const canPickFile = typeof window.__DSH_HOST_PATHS__?.pathFor === 'function';
          const conflict = /CONFLICT|SAVE_UNCONFIRMED/.test(error?.code || '');
          useEffect(() => { Object.assign(pageState, { snapshot, selected, draft, original, query, error, success }); }, [snapshot, selected, draft, original, query, error, success]);
          async function call(method, body) {
            const controller = new AbortController();
            requests.current.set(controller, method);
            const timeout = setTimeout(() => controller.abort(), 15000);
            try {
              const response = await fetch('/api/local-machine-manager', {
                method, credentials: 'same-origin', signal: controller.signal,
                headers: { 'X-DSH-Machine-Manager': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
                ...(body ? { body: JSON.stringify(body) } : {}),
              });
              const value = await response.json();
              if (!response.ok) throw Object.assign(new Error(value.error?.message || response.statusText), { code: value.error?.code });
              return value;
            } finally { clearTimeout(timeout); requests.current.delete(controller); }
          }
          function canLeave() { return !dirty || window.confirm(t('discard')); }
          function select(machine) {
            if (pending || !canLeave()) return;
            setSelected(machine?.id || null);
            const form = machine ? fromMachine(machine) : blank();
            setDraft(form); setOriginal(form); setError(null); setSuccess(null); setInvalidField(null); setFilePickerError(null);
          }
          async function refresh(ask = true) {
            if (ask && !canLeave()) return;
            setPending(true); setError(null); setSuccess(null);
            try {
              const value = await call('GET');
              if (!alive.current) return;
              setSnapshot(value); setDraft(null); setOriginal(null); setSelected(null);
            } catch (cause) {
              if (alive.current) setError({ phase: 'load', code: cause.code || '', message: cause.message });
            } finally { if (alive.current) setPending(false); }
          }
          useEffect(() => {
            alive.current = true;
            const syncSave = () => {
              setSnapshot(pageState.snapshot); setSelected(pageState.selected);
              setDraft(pageState.draft); setOriginal(pageState.original);
              setPending(pageState.saving); setError(pageState.error); setSuccess(pageState.success);
            };
            saveListeners.add(syncSave);
            if (!pageState.saving) {
              if (!pageState.snapshot) refresh(false);
              else {
                // Revalidate on re-entry without silently rebasing an edited form
                // onto another program's revision or changing its block id.
                setPending(true);
                call('GET').then(value => {
                  if (!alive.current) return;
                  if (dirty && value.revision !== snapshot.revision) {
                    setError({ phase: 'save', code: 'CONFLICT', message: '' });
                  } else if (!dirty) {
                    setSnapshot(value);
                    if (selected) {
                      const found = value.machines.find(machine => machine.alias === original?.alias);
                      setSelected(found?.id || null);
                      setDraft(found ? fromMachine(found) : null);
                      setOriginal(found ? fromMachine(found) : null);
                    }
                  }
                }).catch(cause => {
                  if (alive.current) setError({ phase: 'load', code: cause.code || '', message: cause.message });
                }).finally(() => { if (alive.current) setPending(false); });
              }
            }
            return () => {
              alive.current = false; saveListeners.delete(syncSave);
              // A POST may already have committed. Let it settle into the shared
              // page state so returning to the panel shows its actual outcome.
              for (const [request, method] of requests.current) if (method === 'GET') request.abort();
            };
          }, []);
          useEffect(() => {
            if (!dirty) return;
            const beforeUnload = event => { event.preventDefault(); event.returnValue = ''; };
            window.addEventListener('beforeunload', beforeUnload);
            return () => window.removeEventListener('beforeunload', beforeUnload);
          }, [dirty]);
          async function save(event) {
            event.preventDefault();
            if (pending || readonly || conflict) return;
            let validation, field;
            if (!draft.alias.trim() || (!selected && !draft.hostname.trim())) { validation = 'required'; field = !draft.alias.trim() ? 'alias' : 'hostname'; }
            else if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/.test(draft.alias)) { validation = 'invalidAlias'; field = 'alias'; }
            else if (draft.port && (!/^\d+$/.test(draft.port) || +draft.port < 1 || +draft.port > 65535)) { validation = 'invalidPort'; field = 'port'; }
            else if (Object.values(draft).some(value => /[\x00-\x1f\x7f]/.test(value))) { validation = 'invalidLine'; field = Object.keys(draft).find(key => /[\x00-\x1f\x7f]/.test(draft[key])); }
            if (validation) { setInvalidField(field); setError({ phase: 'save', message: t(validation), code: 'FORM' }); inputs.current[field]?.focus(); return; }
            setInvalidField(null);
            Object.assign(pageState, { snapshot, selected, draft, original, query, saving: true, error: null, success: null });
            for (const listener of saveListeners) listener();
            try {
              const value = await call('POST', { revision: snapshot.revision, ...(selected ? { id: selected } : {}), machine: draft });
              const saved = value.machines.find(machine => machine.alias === draft.alias);
              const form = saved ? fromMachine(saved) : draft;
              Object.assign(pageState, { snapshot: value, selected: saved?.id || null, draft: form, original: form, success: { backup: value.backup }, error: null });
            } catch (cause) {
              pageState.error = { phase: 'save', code: cause.code || 'SAVE_UNCONFIRMED', message: cause.message };
            } finally {
              pageState.saving = false;
              for (const listener of saveListeners) listener();
            }
          }
          function chooseIdentityFile(event) {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            try {
              // Electron's preload returns metadata for the user's selected File.
              // Never read, upload or retain the file's contents, or use fakepath.
              const path = window.__DSH_HOST_PATHS__?.pathFor(file);
              if (typeof path !== 'string' || !/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(path) || /[\x00-\x1f\x7f]/.test(path)) throw new Error('Invalid host path');
              setDraft(previous => previous ? { ...previous, identityFile: path } : previous);
              setFilePickerError(null); setSuccess(null);
              if (invalidField === 'identityFile') { setInvalidField(null); setError(null); }
            } catch {
              setFilePickerError(t('pickerFailed'));
            } finally {
              // Reselecting the same file must fire change again.
              input.value = '';
            }
          }
          function field(key, hint, wide, placeholder) {
            const id = 'dsh-mm-' + key;
            const required = key === 'alias' || (key === 'hostname' && !selected);
            const identity = key === 'identityFile';
            const input = h('input', {
                id, name: key, value: draft[key], required, maxLength: key === 'alias' ? 255 : 4096,
                ref: node => { inputs.current[key] = node; },
                inputMode: key === 'port' ? 'numeric' : undefined, autoComplete: 'off', spellCheck: false,
                placeholder: placeholder || t('optionalPlaceholder'), disabled: pending || readonly,
                'aria-invalid': invalidField === key || undefined,
                'aria-describedby': [hint ? id + '-hint' : '', invalidField === key ? id + '-error' : '', identity ? id + '-picker-hint' : ''].filter(Boolean).join(' ') || undefined,
                onChange: event => { setDraft({ ...draft, [key]: event.target.value }); setSuccess(null); if (identity) setFilePickerError(null); if (invalidField === key) { setInvalidField(null); setError(null); } },
              });
            return h('div', { className: 'dsh-mm-field' + (wide ? ' dsh-mm-wide' : ''), key },
              h('label', { className: 'dsh-mm-label', htmlFor: id }, t(key), !required && h('span', { className: 'dsh-mm-optional' }, t('optional'))),
              identity ? h('div', { className: 'dsh-mm-input-row' }, input,
                h('button', {
                  type: 'button', disabled: pending || readonly || !canPickFile,
                  'aria-label': t('chooseKey'), 'aria-describedby': [id + '-picker-hint', filePickerError ? id + '-picker-error' : ''].filter(Boolean).join(' '),
                  onClick: () => { setFilePickerError(null); if (fileInput.current) { fileInput.current.value = ''; fileInput.current.click(); } },
                }, t('chooseFile'))) : input,
              hint && h('span', { id: id + '-hint', className: 'dsh-mm-help' }, t(hint)),
              identity && h('span', { id: id + '-picker-hint', className: 'dsh-mm-help' }, t(canPickFile ? 'pickerHint' : 'pickerUnavailable')),
              identity && filePickerError && h('span', { id: id + '-picker-error', className: 'dsh-mm-help dsh-mm-error', role: 'alert' }, filePickerError),
              invalidField === key && h('span', { id: id + '-error', className: 'dsh-mm-help dsh-mm-error' }, error?.message));
          }
          const machines = snapshot?.machines.filter(machine => [machine.alias, machine.hostname, machine.user].join(' ').toLowerCase().includes(query.toLowerCase())) || [];
          return h('section', { className: 'dsh-mm', 'aria-label': t('title'), 'aria-busy': pending }, h('style', null, css),
            h('div', { className: 'dsh-mm-inner' },
              h('header', null, h('h1', null, t('title')), h('p', { className: 'dsh-mm-muted' }, t('subtitle'))),
              h('div', { className: 'dsh-mm-toolbar' },
                h('button', { type: 'button', className: 'dsh-mm-primary', disabled: pending || !snapshot || snapshot.writable === false, onClick: () => select(null) }, '+ ' + t('new')),
                h('button', { type: 'button', disabled: pending, onClick: () => refresh() }, t('refresh')),
                h('span', { className: 'dsh-mm-spacer' }),
                h('input', { className: 'dsh-mm-search', type: 'search', value: query, 'aria-label': t('search'), placeholder: t('search'), onChange: event => setQuery(event.target.value) })),
              pending && h('div', { className: 'dsh-mm-progress', role: 'progressbar', 'aria-label': t(pageState.saving ? 'saving' : 'loading') }),
              error && h('div', { className: 'dsh-mm-notice dsh-mm-error', role: 'alert' },
                h('p', null, conflict ? t(error.code === 'SAVE_UNCONFIRMED' ? 'uncertain' : 'conflict') : t(error.phase === 'save' ? 'saveFailed' : 'loadFailed')),
                !conflict && h('p', { className: 'dsh-mm-help' }, error.code === 'FORM' ? error.message : (en['error_' + error.code] ? t('error_' + error.code) : t(error.phase === 'save' ? 'saveFailed' : 'loadFailed'))),
                !conflict && error.code !== 'FORM' && h('details', { className: 'dsh-mm-help' }, h('summary', null, t('diagnostics')), error.message),
                (conflict || error.phase === 'load') && h('button', { type: 'button', disabled: pending, onClick: () => refresh() }, t(conflict ? 'reload' : 'retry'))),
              success && h('div', { className: 'dsh-mm-notice', role: 'status' },
                h('p', { className: 'dsh-mm-success' }, t('saved')),
                h('p', { className: 'dsh-mm-help' }, t('workspaceHint')),
                h('p', { className: 'dsh-mm-help' }, t('nextConnection')),
                success.backup && h('p', { className: 'dsh-mm-help' }, t('backup'), ': ', h('code', null, success.backup))),
              snapshot?.writable === false && h('div', { className: 'dsh-mm-notice', role: 'status' }, t('fileReadonly')),
              snapshot?.notes?.length > 0 && h('details', { className: 'dsh-mm-muted' },
                h('summary', null, t('advanced') + ' ' + t('details')),
                h('ul', null, snapshot.notes.map((note, index) => h('li', { key: index }, typeof note === 'string' ? note : JSON.stringify(note))))),
              snapshot && h('div', { className: 'dsh-mm-layout' },
                h('div', { className: 'dsh-mm-list', 'aria-label': t('count', { count: snapshot.machines.length }) },
                  h('p', { className: 'dsh-mm-muted' }, t('count', { count: snapshot.machines.length })),
                  ...machines.map(machine => h('button', { type: 'button', key: machine.id, disabled: pending, 'aria-pressed': selected === machine.id, onClick: () => select(machine) },
                    h('span', { className: 'dsh-mm-alias' }, machine.alias, machine.editable === false && h('span', { className: 'dsh-mm-badge' }, t('readonly'))),
                    h('span', { className: 'dsh-mm-address' }, (machine.user ? machine.user + '@' : '') + (machine.hostname || machine.alias) + (machine.port ? ':' + machine.port : '')))),
                  machines.length === 0 && h('div', { className: 'dsh-mm-empty' }, h('p', null, t(query ? 'noResults' : 'empty')), !query && h('p', { className: 'dsh-mm-help' }, t(snapshot.writable === false ? 'fileReadonly' : 'emptyHint')))),
                draft ? h('form', { className: 'dsh-mm-form', onSubmit: save },
                  h('h2', null, t(selected ? 'edit' : 'create')),
                  h('input', { type: 'file', ref: fileInput, hidden: true, style: { display: 'none' }, tabIndex: -1, 'aria-label': t('chooseKey'), disabled: pending || readonly || !canPickFile, onChange: chooseIdentityFile }),
                  readonly && h('div', { className: 'dsh-mm-notice' }, h('p', null, t('readonlyHint')), current?.reason && h('details', { className: 'dsh-mm-help' }, h('summary', null, t('diagnostics')), current.reason)),
                  h('div', { className: 'dsh-mm-fields' },
                    field('alias', 'aliasHint', true, 'win_gpu'), field('hostname', 'hostnameHint', true, '192.168.50.100'),
                    field('user', 'userHint', false), field('port', 'portHint', false, '22'),
                    field('identityFile', 'keyHint', true, '~/.ssh/id_ed25519'), field('proxyJump', 'jumpHint', true, 'bastion')),
                  h('p', { className: 'dsh-mm-help' }, t('review')),
                  h('div', { className: 'dsh-mm-footer' },
                    h('button', { type: 'submit', className: 'dsh-mm-primary', disabled: pending || readonly || conflict || !dirty }, t(pageState.saving ? 'saving' : 'save')),
                    h('button', { type: 'button', disabled: pending, onClick: () => { if (canLeave()) { setDraft(null); setOriginal(null); setSelected(null); setError(null); } } }, t('cancel'))),
                  h('p', { className: 'dsh-mm-help', style: { marginTop: 12 } }, t('privacy')),
                ) : h('div', { className: 'dsh-mm-empty' }, t('noSelection'))),
              snapshot && h('p', { className: 'dsh-mm-file' }, t('source'), ': ', h('code', null, snapshot.file))));
        }
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panel }, MachinePage)));
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: panel, label: () => t('title'), order: 25 }, Icon)));
      },
    };
  },
});
