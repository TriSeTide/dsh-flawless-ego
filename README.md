# @elysium/flawless-ego（无瑕之人 · Elysium/Flawless-Ego）

管理 Agent 预设清单的 DSH 插件：注册、列出、删除引用磁盘提示词文件的预设，并为每个预设配置它组合的工具组。

> **套件说明**：本插件是 [Elysium-Harness](https://github.com/TriSeTide/Elysium-Harness)（ElyH）套件的一部分；在父仓库 [TriSeTide/Elysium-Harness](https://github.com/TriSeTide/Elysium-Harness) 中配合整套 ElyH 插件使用效果最佳。

## 简介

- **预设即组合**：一个受管预设由提示词文件、身份注入、常用时间上下文、工具组和固定压缩组组成；本插件负责把这份组合注册到 Agent 预设注册表。
- **面向磁盘**：预设引用一个绝对提示词根目录下的 `*.md` 文件；文件内容变化会在下一次装配时生效，并通知当前会话。
- **可视化编辑**：Web 侧边栏提供预设列表与新建页面，可勾选工具、选择/保存工具面（tool face），无需手写 YAML。
- **模型侧工具**：挂载即注册 `preset_list` 与 `preset_create` 两个普通全局工具，卸载即移除，没有全局开关或私有启用状态。
- **边界清晰**：本插件不创建、不切换会话，不编辑提示词正文，也不做模型/cwd 选择；删除预设不会删除提示词文件或自定义工具面。

## 环境要求

- **DSH**：`>=0.2.2-rc.5 <0.3.0`
- **Node.js**：`>=24.9.0`
- 运行 profile 需提供 `tools` 服务（模型工具）与 Web 客户端（侧边栏面板）；缺少 `tools` 时面板与 Host 服务仍可用。

## 安装

在目标 profile 上通过 DSH 插件命令安装（`<profile>` 替换为实际 profile 名）：

```sh
# 从 npm 安装（发布到 npm 后）
dsh plugin --profile <profile> add @elysium/flawless-ego@0.1.0

# 从 GitHub 安装
dsh plugin --profile <profile> add github:TriSeTide/dsh-flawless-ego

# 开发态：链接本地绝对路径
dsh plugin --profile <profile> add link:<绝对路径>
```

本包是独立单包工程，安装后需要存在构建产物：Host 入口 `lib/host/index.js`，浏览器入口 `lib/client.js`。从 GitHub 或本地源码安装时，请先在包目录内执行一次 `pnpm install && pnpm run build && pnpm run bundle`（见“开发”）。

等价地，profile 的 `package.json` 需要声明依赖与 bundle 行：

```json
{
  "dependencies": {
    "@elysium/flawless-ego": "github:TriSeTide/dsh-flawless-ego"
  },
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@elysium/flawless-ego"]
    }
  }
}
```

## 配置

插件唯一的配置字段是 `stateDir`（绝对目录，存放管理文档），在 `cordis.patch.yml` 中给出：

```yaml
- insert:
    - id: elysia-flawless-ego
      name: '@elysium/flawless-ego'
      config:
        stateDir: !!js dshHomePath('flawless-ego')
```

- `stateDir` 为必填；缺失会在加载时直接失败。
- 默认值是当前 harness home 下的 `flawless-ego` 目录，与 `sessions/`、`storages/` 并列；删除该 home 即连同预设清单一起移除。
- `package.json` 的 `dsh.bundle.patch` 指向上述 `cordis.patch.yml`，`dsh.client` 声明 Web 客户端入口；挂载 bundle 行即注册 Host 服务与两个模型工具。

## 使用

### UI 入口

左侧边栏入口 `sidebar.panellist`（id `presets`，order 30）打开主面板 `presets`。

- **预设列表页**：展示合并后的清单，带 `managed`（受管）、`in use`（使用中）与诊断徽章，以及工具数量；内置预设与使用中预设的删除按钮被禁用。
- **创建页**：点击“新建预设”进入，带可见的“返回”操作；再次显示列表时会重新读取。

### 创建页内容

- 元数据：`id`、`name`、`description`、`identity`、`order`。
- 提示词根目录：由 Host 目录选择器提供绝对路径；`listPromptCandidates` 列出根目录下直接的 `*.md` 文件及大小，选择顺序即渲染顺序。
- 工具配置：每个目录工具一个复选框；探针无法激活的工具会被禁用并显示诊断；按工具面（tool face）一键重写全部复选框。
- 工具面：default / common / existing / custom 四类；自定义面可命名保存，且只有选中的自定义面显示删除操作。

### 模型工具

| 工具 | 行为 |
|---|---|
| `preset_list` | 只读：返回合并清单、目录工具及其可用性、全部工具面；传入 `promptRoot` 时额外列出该目录下非空 `*.md` 文件及大小。 |
| `preset_create` | 校验草稿 → 解析提示词根与文件 → 取得本次调用权限 → 委托 `ctx.presetManager.create()`；返回新预设的 id、名称、文件、工具、顺序与工具面来源。 |

`preset_create` 关键参数：`id`、`name`、`identity`、`promptRoot` 必填；`promptFiles`、`tools`、`description`、`toolFace`、`agentInstructions`、`order` 可选。`tools` 省略表示默认面（`tool-web`）；空数组表示无工具；同时给出 `toolFace` 与 `tools` 时二者必须描述同一工具集，以工具面顺序为准。

可选编排器 `relentlessSword` 存在时，工具会显示中文名（`preset_create` → 创建预设，`preset_list` → 列出预设）；不存在时以 id 正常运行。

### 事件

`prompt-files` 子插件在预设作用域内为每个 Agent 注册一段 `complete: true`、`interpolate: false` 的系统提示段；在 `agent/pre-step` 比对每个文件的 SHA-256，变化时注入一条 `source.kind = 'elysia-prompt-change'`、`form: 'snapshot'` 的提示快照（内容为 `{ action: 'add'|'modify'|'remove', path }` 数组），并原位替换上一条，不会累积。

### 典型操作

1. 打开侧边栏“预设”面板，确认当前清单与工具可用性。
2. 点击“新建预设”，填写 `id`/`name`/`identity`，选择提示词根与有序文件。
3. 勾选工具；若已有常用组合，直接选择对应工具面，或调整后“保存为工具面”。
4. 保存后回到列表验证；也可让模型调用 `preset_list` 复核，或由 `preset_create` 在脚本/代理流程中创建。
5. 删除仅限受管且未被任何会话记录的预设；被使用中的预误会拒绝并给出会话 id。
6. 预设只影响之后启动的会话；已有会话继续使用其记录的预设，创建预设不会切换当前会话。

## 数据与权限

### 状态文件

- 管理文档为 `<stateDir>/presets.json`，当前版本 `2`，通过“临时文件 + 一次 rename”原子写入。
- 结构包含 `presets`（预设记录）与 `toolFaces`（自定义工具面）。版本 1 文档可直接读取，在下一次写入时升级为版本 2。
- `stateDir` 默认来自 `dshHomePath('flawless-ego')`，即当前 harness home 下的插件状态目录。

### 凭据

- 本插件不声明、不读取、不写入任何凭据或密钥；无需额外凭据键。

### 权限与审批

- `preset_create` 的创建路径要求 `danger-full-access`。已处于该模式的会话直接执行；更窄的会话会通过审批通道为本次调用临时提权。
- 该审批授权 Host 服务直接写盘，工具本身不运行沙箱命令，因此是一次权限决策，而非对子进程应用模式。
- 缺少 `sandboxPolicy` 服务时失败关闭：`SANDBOX_POLICY_UNAVAILABLE`；更窄会话且无审批通道时：`SANDBOX_ESCALATION_UNAVAILABLE`。
- 删除策略：任何会话（含离线存储会话、已归档会话）记录过的预设都会以 `PRESET_IN_USE` 拒绝删除；`force` 只用于清理“注册已丢失”的文档项，不会覆盖使用中检查。
- 删除预设不会删除提示词文件，也不会删除自定义工具面；`prompt-files` 对提示词文件只读，从不写入。

### 服务接口与错误

Host 服务 `ctx.presetManager`（命名空间 `presetManager`）提供 `list`、`listToolFaces`、`createToolFace`、`deleteToolFace`、`create`、`delete`、`listPromptCandidates`。拒绝以 `presetManager/<CODE>` 跨线传递，例如 `PRESET_ID_INVALID`、`PRESET_ID_EXISTS`、`PRESET_IN_USE`、`PROMPT_ROOT_MISSING`、`PROMPT_FILE_INVALID`、`PROMPT_FILES_EMPTY`、`TOOL_UNAVAILABLE`、`TOOL_FACE_NOT_FOUND`、`STATE_INVALID`、`STATE_WRITE_FAILED`。

## 开发

```sh
cd flawless-ego
pnpm install          # 安装 npm 上 0.2.2-rc.5 的 @deepseek-ai/dsh-*
pnpm run typecheck    # tsc --noEmit
pnpm test             # vitest，82 个用例
pnpm run build        # 产出 lib/host/
pnpm run bundle       # 产出 lib/client.js 供 Web 外壳加载
```

本包为独立工程：从 npm 解析精确 `0.2.2-rc.5` 的 `@deepseek-ai/dsh-*`；`tsconfig.base.json` 是去掉所有源码 `paths` 的本地副本；`build/` 内嵌官方 tsdown 客户端预设及其构建助手，因此 `pnpm run bundle` 无需 harness 检出即可执行。

---

English documentation: [README.en.md](./README.en.md)
