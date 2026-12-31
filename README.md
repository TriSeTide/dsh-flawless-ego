# flawless-ego · 无瑕之人

> **面向 DSH 的 Agent 预设管理插件**：把提示词文件、身份与工具组注册成可复用预设，并提供 Web 面板与模型工具。

## 这个插件是什么

一个独立的 DSH 插件，用来管理 Agent 预设：它把「提示词文件 + 身份 + 工具组 + 固定压缩组」注册成可选预设，并提供 Web 管理面板与两个模型工具，用来创建、编辑、盘点、删除预设。你可以在图形界面里完成全部配置，也可以让模型在运行时用 `preset_list` / `preset_create` 自助管理，不必手写 YAML 或维护脚本。

## 用途

- **复用同一套提示词**：把磁盘上的 `SOUL.md`、`USER.md`、`MEMORY.md` 等文件组合成多个预设，每个预设选择自己的文件及顺序。
- **给非工程使用者一个入口**：预设的元数据、提示词根目录、文件选择、工具开关都在 Web 面板完成，保存前由插件校验。
- **按任务切换工具组**：纯搜索、搜索加文件、全量工具等常用组合一键切换；也可以把一组自定义开关保存成命名的「工具面」。
- **让提示词文件成为唯一事实源**：直接编辑磁盘文件即可，下一次装配自动生效，并在 `agent/pre-step` 通知当前会话哪些文件变了。
- **把预设管理交给模型**：`preset_list` 盘点现状，`preset_create` 在自动化流程里直接创建预设。

适合需要维护多个 Agent 预设的 DSH 用户、需要给团队一个可视化配置入口的部署者，以及希望把预设创建纳入脚本或代理流程的开发者。

## 优势

- **保存前就拒绝错误**：id 必须匹配 `[a-z0-9-]+`；提示词根必须是绝对且存在的目录；文件必须是根目录内（符号链接解析后）的普通文件，且至少一个非空。不满足时返回稳定错误码，不会留下半成品。
- **工具可用性可预检**：插件为每个目录工具注册一次性探针并读取注册表诊断；不可用的工具在 UI 中禁用并显示原因，`preset_create` 也会以 `TOOL_UNAVAILABLE` 提前拒绝，而不是等到运行时才暴露依赖缺失。
- **删除有保护**：任何会话（含离线存储与已归档会话）记录过的预设都会以 `PRESET_IN_USE` 拒绝删除并返回会话 id，避免让会话无法恢复。
- **编辑原位且可回滚**：修改已有受管预设时保留 identity、创建时间、文档顺序与未提交字段；先替换注册项，再原子写入文档，任一步失败都会恢复旧定义与旧文档。内置（bundle/profile 声明）预设保持只读。
- **持久化原子且版本化**：`presets.json` 通过「临时文件 + 一次 rename」写入，文档带版本号；版本 1 文档可直接读取，并在下次写入时升级，不丢记录。
- **变更可观察**：提示词文件逐文件比对 SHA-256，变化时注入一条结构化通知并原位替换上一条，不会累积刷屏。
- **单包交付**：Host 服务、Web 面板与模型工具同属一个包；没有 `tools` 服务时只是不提供模型工具，面板与 Host 服务仍可用。

## 功能

### 预设管理

- 列出合并后的清单：受管（`managed`）、使用中（`inUse`，含会话标题）、工具数量与诊断状态。
- 使用统计按需读取离线会话日志：冷启动缺少投影缓存时最多并行观察 6 个会话，保持清单与会话顺序，并直接复用观测到的标题，避免逐会话串行读取和重复扫描日志。
- 创建：校验 → 注册 → 持久化；注册失败会回滚，不写文档。
- 读取与编辑：`read` 返回完整受管记录供表单回填；`update` 仅修改提交的字段，可空字段用 `null` 清除，空更新不重注册也不写盘。
- 删除：只允许删除本插件拥有、且没有任何会话记录的预设；`force` 仅用于清理「注册已丢失」的文档项。
- 元数据：`id`、`name`、`description`、`identity`、`order`。
- 组合固定为：可选 `agent-instructions`、`prompt-files`、`time-context`、工具组（按记录的工具列表）与 `compaction` 组。

### 工具组与工具面

- 封闭目录共 15 项：`tool-web`、`tool-fs`、`tool-fs-search`、`tool-bash`（仅 POSIX）、`tool-pwsh`（仅 Windows）、`tool-todo`、`tool-ask-user`、`tool-skill`、`tool-jobs`、`tool-goal`、`tool-subagent`、`tool-agent-team`、`tool-present`、`tool-cordis`、`tool-document`。
- 目录项携带固定模块与必要配置；`tool-fs` 不再覆盖 `applyPatch`，沿用 DSH 默认（`edit` 默认开启，`applyPatch` 默认跟随 `edit`，因此 `apply_patch` 可用）。`tool-cordis` 使用内置模块 `@deepseek-ai/dsh-tool-cordis`，与 DSH 内置 Web 预设一致。
- 内置工具面：默认 `tool-web`，以及 `none`、`search`、`search-files`、`full`；此外按已注册预设生成 existing 面，只纳入本目录认识且当前可用的工具，不再标记 `partial`，也不为目录外模块生成空面。
- 自定义面：可命名保存为 `custom-<hex>`，可选择删除；内置面只读。
- 选择任意工具面会重写全部开关；单独调整开关会清除面引用，保存为操作者自己的集合。

### 提示词文件

- 本包的 `prompt-files` 子入口（`flawless-ego/prompt-files`）在预设作用域内为每个 Agent 注册一段 `complete: true`、`interpolate: false` 的系统提示段，文件顺序即渲染顺序。
- 配置的文件不可读时会在提示中显式标出，不会静默丢弃。
- `agent/pre-step` 逐文件比对 SHA-256，注入 `source.kind = 'elysia-prompt-change'`、`form: 'snapshot'` 的通知，内容为 `{ action: 'add' | 'modify' | 'remove', path }` 数组；`surfaceOp: 'replace'` 原位替换上一条。
- 会话首次观测作为基线，因此不会告知会话启动前的历史修改。

### 模型工具

| 工具 | 行为 |
|---|---|
| `preset_list` | 只读：返回清单、目录工具及其可用性、全部工具面；传入 `promptRoot` 时额外列出该目录内非空 `*.md` 文件及大小。 |
| `preset_create` | 校验草稿 → 解析提示词根与文件 → 取得本次调用权限 → 委托 `ctx.presetManager.create()`；返回新预设的 id、名称、文件、工具、顺序与工具面来源。 |

`preset_create` 必填 `id`、`name`、`identity`、`promptRoot`；可选 `promptFiles`、`tools`、`description`、`toolFace`、`agentInstructions`、`order`。省略 `tools` 表示默认面（`tool-web`），空数组表示无工具；同时给出 `toolFace` 与 `tools` 时二者必须描述同一工具集，以工具面顺序为准。

### Web 面板

- 左侧边栏入口 `sidebar.panellist`（id `presets`，order 30）打开主面板 `presets`。
- 列表页展示合并清单，带 `managed` / `in use` / 诊断徽章与工具数量；内置预设和使用中预设的删除按钮被禁用。
- 受管预设有“编辑”入口：读取完整记录后回填同一表单，标识只读，保存后原位更新并返回列表；内置（非受管）预设不显示编辑与删除入口。
- 创建页包含元数据、提示词根选择、有序文件选择、工具开关与工具面选择；“新建预设”进入后带可见的“返回”操作，再次显示列表时重新读取。
- 提示词根目录优先调用 Host 原生选择器；Linux 缺少 zenity/kdialog、无显示或远程会话由 browse 后端服务时，自动改用应用内目录浏览器（`directory.browser.dialog`），可逐级浏览和新建目录。
- 自定义面可命名保存；只有选中的自定义面显示删除操作。

### Host 服务

`ctx.presetManager`（命名空间 `presetManager`）提供 `list`、`listToolFaces`、`createToolFace`、`deleteToolFace`、`create`、`read`、`update`、`delete`、`listPromptCandidates`。拒绝以 `presetManager/<CODE>` 跨线传递，例如 `PRESET_ID_INVALID`、`PRESET_ID_EXISTS`、`PRESET_IN_USE`、`PRESET_NOT_MANAGED`、`PRESET_NOT_FOUND`、`PRESET_UPDATE_INVALID`、`PROMPT_ROOT_MISSING`、`PROMPT_FILE_INVALID`、`PROMPT_FILES_EMPTY`、`TOOL_UNAVAILABLE`、`TOOL_FACE_NOT_FOUND`、`STATE_INVALID`、`STATE_WRITE_FAILED`。

## 环境要求

- **DSH**：`^0.4.0-rc.1`
- **Node.js**：`^24.22.3 || >=26.13.1`
- 运行 profile 需提供 `tools` 服务（模型工具）与 Web 客户端（侧边栏面板）；缺少 `tools` 时面板与 Host 服务仍可用。

## 安装

在目标 profile 上通过 DSH 插件命令安装（`<profile>` 替换为实际 profile 名）：

```sh
# 从 GitHub 安装
dsh plugin --profile <profile> add github:TriSeTide/dsh-flawless-ego

# 从 npm 安装
dsh plugin --profile <profile> add @trisetide/flawless-ego@0.1.4

# 开发态：链接本地绝对路径
dsh plugin --profile <profile> add link:<绝对路径>
```

本包是独立单包工程，安装后需要存在构建产物：Host 入口 `lib/host/index.js`，浏览器入口 `lib/client.js`。从 GitHub 或本地源码安装时，请先在包目录内执行一次 `pnpm install && pnpm run build && pnpm run bundle`（见“开发”）。

等价地，profile 的 `package.json` 需要声明依赖与 bundle 行：

```json
{
  "dependencies": {
    "@trisetide/flawless-ego": "github:TriSeTide/dsh-flawless-ego"
  },
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@trisetide/flawless-ego"]
    }
  }
}
```

## 配置

插件唯一的配置字段是 `stateDir`（绝对目录，存放管理文档），在 `cordis.patch.yml` 中给出：

```yaml
- insert:
    - id: elysia-flawless-ego
      name: '@trisetide/flawless-ego'
      config:
        stateDir: !!js dshHomePath('flawless-ego')
```

- `stateDir` 为必填；缺失会在加载时直接失败。
- 默认值是当前 harness home 下的 `flawless-ego` 目录，与 `sessions/`、`storages/` 并列；删除该 home 即连同预设清单一起移除。
- `package.json` 的 `dsh.bundle.patch` 指向上述 `cordis.patch.yml`，`dsh.client` 声明 Web 客户端入口；挂载 bundle 行即注册 Host 服务与两个模型工具。

## 使用

### 典型操作

1. 打开侧边栏“预设”面板，确认当前清单与工具可用性。
2. 点击“新建预设”，填写 `id`/`name`/`identity`，选择提示词根与有序文件。
3. 勾选工具；若已有常用组合，直接选择对应工具面，或调整后“保存为工具面”。
4. 保存后回到列表验证；也可让模型调用 `preset_list` 复核，或由 `preset_create` 在脚本/代理流程中创建。
5. 编辑已有受管预设时点击列表行的“编辑”，修改名称、说明、身份、提示词、顺序与工具面后保存；标识保持不变。内置预设只读。
6. 删除仅限受管且未被任何会话记录的预设；使用中的预误会拒绝并给出会话 id。
7. 预设只影响之后启动的会话；已有会话继续使用其记录的预设，创建或编辑预设不会切换当前会话。

## 数据与权限

### 状态文件

- 管理文档为 `<stateDir>/presets.json`，当前版本 `2`，通过“临时文件 + 一次 rename”原子写入。
- 结构包含 `presets`（预设记录）与 `toolFaces`（自定义工具面）。版本 1 文档可直接读取，在下一次写入时升级为版本 2。
- DSH 0.2.3-alpha.2 将 Office 工具改名为 Document 工具（`@deepseek-ai/dsh-tool-document`，行 id `tool-document`）；旧文档里的 `tool-office` id 会在读取时映射为 `tool-document`，并在下一次写入时回写。
- `stateDir` 默认来自 `dshHomePath('flawless-ego')`，即当前 harness home 下的插件状态目录。

### 凭据

- 本插件不声明、不读取、不写入任何凭据或密钥；无需额外凭据键。

### 权限与审批

- `preset_create` 的创建路径要求 `danger-full-access`。已处于该模式的会话直接执行；更窄的会话会通过审批通道为本次调用临时提权。
- 该审批授权 Host 服务直接写盘，工具本身不运行沙箱命令，因此是一次权限决策，而非对子进程应用模式。
- 缺少 `sandboxPolicy` 服务时失败关闭：`SANDBOX_POLICY_UNAVAILABLE`；更窄会话且无审批通道时：`SANDBOX_ESCALATION_UNAVAILABLE`。
- 删除策略：任何会话（含离线存储会话、已归档会话）记录过的预设都会以 `PRESET_IN_USE` 拒绝删除；`force` 只用于清理“注册已丢失”的文档项，不会覆盖使用中检查。
- 编辑策略：只有本插件文档中记录的预设可编辑；bundle/profile 声明的内置预设（如 `standard`、`chat`、`ptc`、`minimal`）以 `PRESET_NOT_MANAGED` 拒绝读取详情与写入。编辑不改 `id`、`createdAt` 及文档位置；提示词根或文件列表变化时才重新读取文件并校验，因此提示词目录暂时不可用时仍可修改名称、身份、顺序与工具。写入失败或注册失败会回滚到旧定义与旧文档。
- 删除预设不会删除提示词文件，也不会删除自定义工具面；`prompt-files` 对提示词文件只读，从不写入。

## 开发

```sh
cd flawless-ego
pnpm install          # 安装 npm 上 0.4.0-rc.1 的 @deepseek-ai/dsh-*
pnpm run typecheck    # tsc --noEmit
pnpm test             # vitest，96 个用例
pnpm run build        # 产出 lib/host/
pnpm run bundle       # 产出 lib/client.js 供 Web 外壳加载
```

本包为独立工程：从 npm 解析精确 `0.4.0-rc.1` 的 `@deepseek-ai/dsh-*`；`tsconfig.base.json` 是去掉所有源码 `paths` 的本地副本；`build/` 内嵌官方 tsdown 客户端预设及其构建助手，因此 `pnpm run bundle` 无需额外检出即可执行。

## English

[English README →](./README.en.md)

## License

MIT
