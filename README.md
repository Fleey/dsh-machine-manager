# DSH 机器管理

[![Tests](https://github.com/Fleey/dsh-machine-manager/actions/workflows/test.yml/badge.svg)](https://github.com/Fleey/dsh-machine-manager/actions/workflows/test.yml)
[![Publish to npm](https://github.com/Fleey/dsh-machine-manager/actions/workflows/publish.yml/badge.svg)](https://github.com/Fleey/dsh-machine-manager/actions/workflows/publish.yml)
[![npm](https://img.shields.io/npm/v/dsh-machine-manager.svg)](https://www.npmjs.com/package/dsh-machine-manager)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

为 DSH 提供左侧 **机器管理** 入口，查看、新增和修改本机 SSH 机器。适配并核对 DSH `0.3.0-rc.3` 接口，无第三方运行依赖或安装脚本。

支持机器名称、IP／主机名、SSH 用户、端口、私钥路径和跳板机。DSH 桌面端可通过文件对话框选择私钥。界面支持中文和英文，使用 DSH 的主题与侧栏。

## 功能图解

以下是功能与操作流程示意图，**不是实际界面截图**，不包含真实机器配置。图片中的内容对应当前实现；实际界面会随 DSH 主题和客户端变化。

![DSH 机器管理功能示意图：从侧栏打开面板，查看、新增和修改 SSH 机器，支持六项连接参数。](assets/overview.png)

![私钥路径选择流程示意图：打开系统文件对话框，将完整路径填入草稿，确认后保存；只使用路径，不读取私钥内容。](assets/private-key-path.png)

![已有配置保存流程示意图：通过初步检查后写入临时文件、备份原配置、再次检查冲突，然后原子替换；替换前发现冲突时拒绝覆盖并保留页面草稿。](assets/save-flow.png)

市场展示图片的顺序由仓库根目录的 `screenshots.json` 声明。配图是本项目原创，按 MIT 许可证提供；可在安装 Pillow 的开发环境中运行 `python scripts/render-readme-art.py` 重新生成，其他系统可通过 `--font` 和 `--latin-font` 指定字体。

## 安装

在 DSH **插件 → 添加插件** 中填写 npm 包名：

```text
dsh-machine-manager
```

也可以使用 GitHub 安装来源：

```text
github:Fleey/dsh-machine-manager
```

也可以克隆后安装本地目录：

```sh
git clone https://github.com/Fleey/dsh-machine-manager.git
cd dsh-machine-manager
```

将此目录交给 DSH 插件管理器安装即可，无需安装依赖或构建。安装后左侧出现 **机器管理**。

本项目是独立的社区插件，与 DeepSeek 官方无隶属关系。可通过 [npm](https://www.npmjs.com/package/dsh-machine-manager)、GitHub 或本地目录安装。若刚发布的版本尚未被默认解析到，可指定完整版本，例如 `dsh-machine-manager@1.1.0`，以 registry 实际可用版本为准。

早期本地包名为 `@local/dsh-machine-manager`。从旧本地安装迁移到 npm 安装时，请先停用并移除旧包，再安装新版，避免同一个机器管理入口被重复挂载；SSH 配置与备份不会因移除插件而删除。

## 使用

1. 打开左侧 **机器管理**。
2. 选择已有机器进行编辑，或点击 **新增机器**。
3. 填写机器名称、IP / 主机名，以及可选的 SSH 用户、端口、私钥文件路径、跳板机。
4. 点击 **保存机器**。保存成功后显示备份位置。
5. 新建会话时，从 **Local machine** 机器菜单中选择机器和远程工作目录。

名称对应 OpenSSH 的 `Host` 别名，地址对应 `HostName`。新增需要地址；已有机器可以不声明 `HostName`，沿用 SSH 默认值或别名。清空可选项会移除该块中的对应指令，继续沿用其他 SSH 默认配置。列表展示的是本配置块里的值，并非 `ssh -G` 计算后的完整连接参数。

### 选择私钥文件

在 **私钥文件路径** 旁点击 **选择文件**，从系统文件对话框中选中私钥，即可填入完整路径；仍需点击 **保存机器** 才会写入 SSH 配置。取消选择会保留原路径，也支持再次选择同一个文件或手动修改路径。

macOS 中可以在文件对话框内按 `⌘⇧G`，输入 `~/.ssh/` 进入隐藏的 SSH 目录。请选择私钥文件，不是对应的 `.pub` 公钥。

文件选择使用 DSH Desktop 的 `__DSH_HOST_PATHS__.pathFor(File)` 路径接口，只取得所选文件的路径，不读取或上传文件内容。未提供该接口的桌面版本或普通浏览器会禁用选择按钮并提示手动填写；此时应填写运行 DSH 的机器上的路径，浏览器本地文件名或 `C:\fakepath\...` 不能作为有效 SSH 路径。

## 保存方式

- 默认且仅管理运行 DSH 的用户的 `~/.ssh/config`。
- 保留其他 Host 块、注释、换行格式及未管理的 SSH 选项。
- 写入前将原文备份到同目录 `config.dsh-backup-时间戳-随机后缀`。
- 使用同目录临时文件和原子替换；新配置和备份权限均为 `0600`。
- 检查读取时的 revision，并使用插件内部队列和独占锁协调写入。检测到外部修改时保留草稿并拒绝覆盖。
- 没有变化的保存完全只读，不创建备份、锁或临时文件。
- 只保存私钥路径，不读取私钥、不生成密钥、不连接远程机器。

需要 DSH 的执行机器功能（`@deepseek-ai/dsh-client-ui-exec-host`）来显示会话中的机器选择菜单。该功能的自动发现插件监听 SSH 配置变化并更新机器列表。这个插件本身不切换会话机器，也不安装或配置远端执行环境。若 DSH 未启用执行机器功能，管理 SSH 配置仍可用，但不会出现机器选择菜单。自定义了发现配置路径或 Host 白名单时，需自行让其与本插件的默认路径一致。

## 保护范围和限制

- 含 `Include` 或 `Match` 的文件整体只读，防止破坏跨文件或条件语义。
- 多别名、通配符、否定模式、重复 Host 或多个受管指令的复杂块只读；新增或更名若落入复杂模式也拒绝保存。
- 不跟随配置文件符号链接或硬链接；文件须为普通 UTF-8 文件且不超过 256 KiB。
- 不提供删除机器、读取私钥、生成密钥或自动连接测试。
- 外部编辑器不遵守插件锁时，最终检查与原子替换间仍有文件系统无法完全消除的并发窗口。不要同时从多个编辑器保存同一配置。
- SSH 参数变更作用于下次建立的连接；现有连接可能继续使用旧参数。
- 备份保留在 SSH 配置目录中，插件不会自动删除。

## 本地安装与卸载

在 DSH **插件 → 添加插件** 中安装此本地目录或打包的 `.tgz`。安装后左侧出现 **机器管理**。关闭插件只移除界面及工具，不撤销已保存的 SSH 配置，也不会删除备份。

本地目录安装会引用源码目录，请保留目录。更新代码后需由插件管理器重新组合对应条目，使 Host 和 Client 更新生效。

## Agent 工具

插件提供 `manage_ssh_machines`：

- `action: "list"`：获取机器、配置文件 revision 和机器 id。
- `action: "save"`：携带最新 revision、完整 machine 对象，编辑时传 id，新增时省略 id。

界面和工具调用同一服务。Agent 保存时使用当前会话的权限：Full access 模式直接执行，其余模式需要 DSH 对本次调用授权，未获授权时拒绝写入。此工具管理的是 DSH 所在机器的 SSH 配置，与当前会话是否选择远程执行机器无关。

## 开发与验证

开发需要 Node.js 22 或更新版本，无需执行 `npm install`。

```sh
npm test
npm run check
npm run check:package
npm pack --ignore-scripts
```

测试使用独立临时配置，不修改用户 SSH 配置，不连接任何远程主机。覆盖格式保留、空文件新增、备份权限、并发冲突、重复别名、复杂配置、路径转义、无变化保存、HTTP owner 校验，以及界面入口与工具共用服务的行为。

GitHub Actions 在 Linux 和 macOS、Node.js 22 和 24 上运行同一组测试，并实际打包、检查导出文件、前后端包名与资源完整性。发布控制测试还覆盖版本标签不匹配、预发布分流、非 main 提交和仅预演允许无标签等情况。执行结果可在仓库 Actions 页面查看。

欢迎通过 Issue 报告问题，或通过 Pull Request 提交改进。提交前请运行测试和语法检查，并为 SSH 配置读写变更补充隔离测试。请使用示例地址和虚构用户名，避免在 Issue、日志或测试中上传真实 SSH 配置、私钥或令牌。

## CI/CD 与 npm 发布

### 自动发布行为

推送 `v<版本号>` 标签后，`publish.yml` 会确认标签与 `package.json` 完全一致、标签指向的提交在 `main` 历史中，再对同一个提交运行 Linux/macOS × Node.js 22/24 测试矩阵。全部通过后，工作流打包并校验实际 `.tgz`，上传为保留 14 天的 Actions artifact，然后将同一份文件发布到 npm。

正式版本发布到 `latest`；如 `1.2.0-rc.1` 的预发布版本使用 `next`。发布任务使用 Node.js 24、npm 11.18.0 和 npm 官方 OIDC 可信发布，并携带来源证明；只有发布 job 有 `id-token: write` 权限，不需要在 GitHub 存储长期 npm token。包没有依赖，所以工作流不需要 `npm ci` 或构建步骤。

### 首次发布与账号接入

本仓库已完成 npm 首次发布与下表中的可信发布绑定。下面记录首次接入步骤，供维护者迁移或重新配置时参考。

npm 的可信发布配置要求包已经存在，因此首次发布需要维护者在自己的 npm 账号完成一次登录和发布。使用 Node.js 24 与 npm 11.18.0 或更新兼容版本，在仓库根目录运行：

```sh
npm login --registry=https://registry.npmjs.org/
npm publish --access public --registry=https://registry.npmjs.org/
```

`npm publish` 会先运行语法检查、测试与打包检查。登录、账号双重验证和网页授权由维护者自行完成，不要把密码、验证码或 token 写进仓库、Issue 或聊天。

首次发布成功后，在 npm 包的 **Settings → Trusted publishing** 添加 GitHub Actions：

| 配置项 | 值 |
| --- | --- |
| Organization or user | `Fleey` |
| Repository | `dsh-machine-manager` |
| Workflow filename | `publish.yml` |
| Environment name | 留空，工作流未声明 environment |
| Allowed actions | 允许直接 `npm publish` |

也可在启用 2FA 并完成登录后，通过 CLI 配置同一项授权：

```sh
npm trust github dsh-machine-manager --repo Fleey/dsh-machine-manager --file publish.yml --allow-publish --registry=https://registry.npmjs.org/
```

新建可信发布配置后，须在 npm 规定的有效期内完成首次可信发布（当前为 2 天）；下一节的新版本标签会触发它。首次手动发布的版本已经存在时，不要用相同版本再次发布；npm 不允许覆盖已发布版本。配置和限制以 [npm 可信发布文档](https://docs.npmjs.com/trusted-publishers) 与 [npm trust 文档](https://docs.npmjs.com/cli/v11/commands/npm-trust) 为准。

### 后续发版

从已经推送到 `main` 的干净工作区执行，例如把 `1.1.0` 更新为 `1.1.1`：

```sh
npm version patch
git push origin main --follow-tags
```

次版本、主版本或预发布也可以先用 `npm version` 设置相应版本，再推送生成的标签。若发布失败，修复 npm 侧授权后可重跑该次工作流，或手动选择原标签重试；如果需要修改包内容，应创建新版本，不能移动已发布标签或覆盖 npm 版本。

### 预演与手动重试

首次配置账号前，就可以在 GitHub Actions 的 **Publish to npm → Run workflow** 中选择 `main`，保留 `dry_run: true`、留空 `tag`，验证当前 `main` 的测试、打包和发布预演：

```sh
gh workflow run publish.yml --repo Fleey/dsh-machine-manager --ref main -f dry_run=true
```

手动真正发布时填写已有标签并关闭预演，例如尚未发布的 `v1.1.1`：

```sh
gh workflow run publish.yml --repo Fleey/dsh-machine-manager --ref main -f tag=v1.1.1 -f dry_run=false
```

预演会上传同样经过检查的包，但不写入 npm，也不能证明账号权限或 OIDC 授权已配置成功。首次发布和后续发版都应检查 `npm view dsh-machine-manager@<版本> dist.tarball --registry=https://registry.npmjs.org/`，并确认对应 tarball 可下载后，再向使用者宣布版本可用。

## Verification scope

The implementation uses the installed DSH `main` and `sidebar.panellist` slot contracts and the `webServer`, `tools`, `approval` and locale APIs. Automated tests cover storage and API behavior. A static UI/UX review has been completed. Browser and desktop visual verification requires a connected browser extension or accessibility permissions; installation alone does not establish the rendered appearance.

## License

[MIT](LICENSE).
