# @elysium/flawless-ego (Elysium/Flawless-Ego)

A DSH plugin that manages the Agent preset roster: register, list, and delete presets that reference prompt files on disk, and choose the tool group each preset composes.

> **Suite note**: This plugin is part of the [Elysium-Harness](https://github.com/TriSeTide/Elysium-Harness) (ElyH) suite. It works best in the parent repository [TriSeTide/Elysium-Harness](https://github.com/TriSeTide/Elysium-Harness) together with the full set of ElyH plugins.

## Overview

- **A preset is a composition**: prompt files, identity, normal time context, a tool group, and a fixed compaction group; this plugin registers that composition with the Agent preset registry.
- **Disk-backed prompts**: a preset references `*.md` files under one absolute prompt root. Edits take effect on the next assembly and are announced to the running session.
- **Visual editing**: a Web sidebar entry opens a preset list and a create page with tool checkboxes and tool-face selection; no hand-written YAML.
- **Model tools**: mounting registers `preset_list` and `preset_create` as ordinary global tools; unmounting removes them. No global switch, no private enabled state.
- **Clear boundaries**: it never creates or switches a session, never edits prompt bodies, and deleting a preset never deletes prompt files or custom tool faces.

## Requirements

- **DSH**: `>=0.2.2-rc.5 <0.3.0`
- **Node.js**: `>=24.9.0`
- The running profile must provide the `tools` service (model tools) and the Web client (sidebar panel). Without `tools`, the panel and Host service still work.

## Install

Install on a target profile with the DSH plugin command (replace `<profile>`):

```sh
# From npm (once published)
dsh plugin --profile <profile> add @elysium/flawless-ego@0.1.0

# From GitHub
dsh plugin --profile <profile> add github:TriSeTide/dsh-flawless-ego

# Local development: link an absolute path
dsh plugin --profile <profile> add link:<absolute-path>
```

This package is a standalone single-package project; after install the build outputs must exist: Host entry `lib/host/index.js` and browser entry `lib/client.js`. For a GitHub or local source install, run `pnpm install && pnpm run build && pnpm run bundle` in the package directory once (see Develop).

Equivalently, the profile `package.json` declares the dependency and the bundle row:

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

## Configuration

The only configuration field is `stateDir` (absolute directory holding the manager document), declared in `cordis.patch.yml`:

```yaml
- insert:
    - id: elysia-flawless-ego
      name: '@elysium/flawless-ego'
      config:
        stateDir: !!js dshHomePath('flawless-ego')
```

- `stateDir` is required; a missing value fails at load.
- The default is the `flawless-ego` directory under the current harness home, beside `sessions/` and `storages/`; deleting that home removes the roster with it.
- `package.json` points `dsh.bundle.patch` at this `cordis.patch.yml` and declares the Web entry via `dsh.client`; mounting the bundle row registers the Host service and the two model tools.

## Usage

### UI entry

A left-sidebar entry `sidebar.panellist` (id `presets`, order 30) opens the `presets` main panel.

- **List page**: the merged roster with `managed` / `in use` / diagnostic badges and the tool count; delete is disabled for built-in and in-use presets.
- **Create page**: reached from "New preset", with a visible Back action; the list is re-read when shown again.

### Create page

- Metadata: `id`, `name`, `description`, `identity`, `order`.
- Prompt root: chosen with the Host directory picker; `listPromptCandidates` lists the direct `*.md` files with sizes; selection order is render order.
- Tools: one checkbox per catalog tool, disabled with its diagnostic when the probe could not activate it; a tool-face selector rewrites every checkbox at once.
- Tool faces: default / common / existing / custom; a custom face can be named and saved, and only a selected custom face shows a delete action.

### Model tools

| Tool | Behavior |
|---|---|
| `preset_list` | Read-only: returns the merged roster, catalog tools with availability, and all tool faces; with `promptRoot` it also lists non-blank `*.md` files in that directory with sizes. |
| `preset_create` | Validates the draft → resolves root and files → obtains the call's permission → delegates to `ctx.presetManager.create()`; returns the preset id, name, files, tools, order, and face provenance. |

`preset_create` requires `id`, `name`, `identity`, `promptRoot`; `promptFiles`, `tools`, `description`, `toolFace`, `agentInstructions`, and `order` are optional. Omitting `tools` means the default face (`tool-web`); an empty array means no tools; supplying both `toolFace` and `tools` requires the same tool set, with the face order winning.

When the optional orchestrator `relentlessSword` is present, tools show Chinese display names (`preset_create` → 创建预设, `preset_list` → 列出预设); without it they run under their ids.

### Events

Inside a preset scope the `prompt-files` child registers one `complete: true`, `interpolate: false` system-prompt section per Agent. On `agent/pre-step` it compares per-file SHA-256 hashes and injects one notice (`source.kind = 'elysia-prompt-change'`, `form: 'snapshot'`, a `{ action, path }` array), replacing the previous notice in place.

### Typical flow

1. Open the "presets" sidebar panel and check the roster and tool availability.
2. Click "New preset", fill `id`/`name`/`identity`, and pick the prompt root and ordered files.
3. Select tools, or choose a tool face and optionally save the adjusted switches as a custom face.
4. Save and verify in the list; the model can double-check with `preset_list` or create programmatically with `preset_create`.
5. Delete only managed presets that no session has recorded; an in-use preset is refused with its session ids.
6. A preset affects sessions started afterward; existing sessions keep their recorded preset, and creating one never switches the current session.

## Data and permissions

### State

- The manager document is `<stateDir>/presets.json`, version `2`, written atomically through a temporary file plus one rename.
- It holds `presets` (records) and `toolFaces` (custom faces). A version 1 document is read directly and upgraded to version 2 on the next write.
- `stateDir` defaults to `dshHomePath('flawless-ego')` under the current harness home.

### Credentials

- This plugin declares, reads, and writes no credentials or keys; no credential entry is needed.

### Permissions and approval

- `preset_create` requires `danger-full-access`. A session already in that mode runs without a prompt; a narrower session asks through the approval seam to widen for this one call.
- The approval authorizes a direct write by the Host service; the tool runs no sandboxed command, so it is a permission decision, not a mode applied to a child process.
- Without the `sandboxPolicy` service it fails closed with `SANDBOX_POLICY_UNAVAILABLE`; a narrower session with no approval channel fails with `SANDBOX_ESCALATION_UNAVAILABLE`.
- Delete policy: a preset recorded by any session (including offline stored and archived sessions) is refused with `PRESET_IN_USE`; `force` only clears an entry whose registration is gone and never overrides the in-use check.
- Deleting a preset never deletes prompt files or custom tool faces; `prompt-files` only reads prompt files.

### Service and errors

The Host service `ctx.presetManager` (namespace `presetManager`) exposes `list`, `listToolFaces`, `createToolFace`, `deleteToolFace`, `create`, `delete`, `listPromptCandidates`. Refusals cross the wire as `presetManager/<CODE>`, e.g. `PRESET_ID_INVALID`, `PRESET_ID_EXISTS`, `PRESET_IN_USE`, `PROMPT_ROOT_MISSING`, `PROMPT_FILE_INVALID`, `PROMPT_FILES_EMPTY`, `TOOL_UNAVAILABLE`, `TOOL_FACE_NOT_FOUND`, `STATE_INVALID`, `STATE_WRITE_FAILED`.

## Develop

```sh
cd flawless-ego
pnpm install          # installs @deepseek-ai/dsh-* 0.2.2-rc.5 from npm
pnpm run typecheck    # tsc --noEmit
pnpm test             # vitest, 82 specs
pnpm run build        # emits lib/host/
pnpm run bundle       # emits lib/client.js for the Web shell
```

The package is standalone: it resolves the exact `0.2.2-rc.5` `@deepseek-ai/dsh-*` from npm; `tsconfig.base.json` is a local copy with all source `paths` removed; `build/` vendors the official tsdown client preset and its helpers, so `pnpm run bundle` runs without a harness checkout.

---

中文文档：[README.md](./README.md)
