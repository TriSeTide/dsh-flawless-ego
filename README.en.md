# flawless-ego · Flawless-Ego

> **An Agent preset management plugin for DSH**: register prompt files, identity, and tool groups as reusable presets, with a Web panel and model tools.

## What this plugin is

A standalone DSH plugin that manages Agent presets. It registers "prompt files + identity + tool group + fixed compaction group" as selectable presets, and adds a Web management panel plus two model tools to create, edit, inspect, and delete them. You can configure everything in the GUI, or let a model manage presets at runtime with `preset_list` / `preset_create` — no hand-written YAML and no custom scripts.

## Use cases

- **Reuse one prompt set**: compose prompt files such as `SOUL.md`, `USER.md`, and `MEMORY.md` from disk into multiple presets, each with its own file list and order.
- **Give non-engineers an entry point**: metadata, prompt root, file selection, and tool switches are all handled in the Web panel and validated before saving.
- **Switch tool groups by task**: one-click common combinations (search only, search + files, full toolset) or save a custom switch set as a named tool face.
- **Keep prompt files as the single source of truth**: edit files on disk; the next assembly picks them up and the running session is told which files changed.
- **Hand preset management to the model**: `preset_list` inspects the roster, `preset_create` creates a preset inside an automated flow.

Suitable for DSH users maintaining several Agent presets, deployers who need a visual configuration entry point for a team, and developers wiring preset creation into scripts or agent flows.

## Advantages

- **Errors are rejected before saving**: ids must match `[a-z0-9-]+`; the prompt root must be an absolute existing directory; files must be regular files inside that root after symlink resolution, with at least one non-blank. Violations return a stable error code and leave no partial record.
- **Tool availability is prechecked**: the plugin registers a one-shot probe per catalog tool and reads the registry diagnostic. Unavailable tools are disabled in the UI with their reason, and `preset_create` refuses early with `TOOL_UNAVAILABLE` instead of failing later at runtime.
- **Deletion is protected**: a preset recorded by any session (including offline stored and archived sessions) is refused with `PRESET_IN_USE` and the session ids, so a session never becomes unresumable.
- **Edits are in place and reversible**: editing a manager-owned preset preserves its identity, creation time, document position, and omitted fields. The new registration is installed before the atomic document write, and either failure restores the old definition and document. Built-in (bundle/profile-declared) presets stay read-only.
- **Atomic, versioned persistence**: `presets.json` is written through a temporary file plus one rename, and the document carries a version. A version 1 document is read directly and upgraded on the next write, so no record is lost.
- **Changes are observable**: prompt files are compared per file with SHA-256; a change injects one structured notice and replaces the previous one in place, so notices never accumulate.
- **Single-package delivery**: the Host service, Web panel, and model tools ship in one package; without the `tools` service only the model tools are absent — the panel and Host service still work.

## Features

### Preset management

- Lists the merged roster: `managed`, `inUse` (with session titles), tool count, and activation diagnostic.
- Usage scans read offline session logs on demand: with no cold projection cache they observe at most 6 sessions concurrently, keep roster and session order, and reuse the observed title instead of serially reading and rescanning every log.
- Create: validate → register → persist; a failed registration rolls back and writes no document.
- Read and edit: `read` returns the complete managed record to prefill the form; `update` changes only submitted fields, clears optional ones with `null`, and skips re-registration and disk writes for an empty update.
- Delete: only presets owned by this plugin and recorded by no session; `force` only clears a document entry whose registration is gone.
- Metadata: `id`, `name`, `description`, `identity`, `order`.
- Fixed composition: optional `agent-instructions`, `prompt-files`, `time-context`, the recorded tool group, and a `compaction` group.

### Tool group and tool faces

- A closed 15-entry catalog: `tool-web`, `tool-fs`, `tool-fs-search`, `tool-bash` (POSIX only), `tool-pwsh` (Windows only), `tool-todo`, `tool-ask-user`, `tool-skill`, `tool-jobs`, `tool-goal`, `tool-subagent`, `tool-agent-team`, `tool-present`, `tool-cordis`, `tool-document`.
- Catalog entries carry fixed modules and required configuration; `tool-fs` no longer overrides `applyPatch`, so it follows the DSH default (`edit` defaults to true and `applyPatch` defaults to `edit`, keeping `apply_patch` enabled). `tool-cordis` uses the built-in `@deepseek-ai/dsh-tool-cordis` module, matching DSH's shipped Web presets.
- Built-in faces: default `tool-web`, plus `none`, `search`, `search-files`, and `full`; existing faces are derived from registered presets using only catalog tools available in this deployment, never marked `partial` and never emitted empty for modules outside the catalog.
- Custom faces: saved as `custom-<hex>` and deletable; built-in faces are read-only.
- Choosing a face rewrites every switch; adjusting a single switch clears the face reference and saves the operator's own set.

### Prompt files

- The `flawless-ego/prompt-files` child registers one `complete: true`, `interpolate: false` system-prompt section per Agent inside the preset scope; file order is render order.
- A configured file that becomes unreadable is named in the prompt instead of being dropped silently.
- On `agent/pre-step` it compares per-file SHA-256 hashes and injects a `source.kind = 'elysia-prompt-change'`, `form: 'snapshot'` notice containing a `{ action: 'add' | 'modify' | 'remove', path }` array; `surfaceOp: 'replace'` replaces the previous notice in place.
- A session's first observation is its baseline, so edits made before it started are not reported.

### Model tools

| Tool | Behavior |
|---|---|
| `preset_list` | Read-only: returns the roster, catalog tools with availability, and all tool faces; with `promptRoot` it also lists non-blank `*.md` files in that directory with sizes. |
| `preset_create` | Validates the draft → resolves root and files → obtains the call's permission → delegates to `ctx.presetManager.create()`; returns the preset id, name, files, tools, order, and face provenance. |

`preset_create` requires `id`, `name`, `identity`, and `promptRoot`; `promptFiles`, `tools`, `description`, `toolFace`, `agentInstructions`, and `order` are optional. Omitting `tools` means the default face (`tool-web`); an empty array means no tools; supplying both `toolFace` and `tools` requires the same tool set, with the face order winning.

### Web panel

- A left-sidebar entry `sidebar.panellist` (id `presets`, order 30) opens the `presets` main panel.
- The list page shows the merged roster with `managed` / `in use` / diagnostic badges and the tool count; delete is disabled for built-in and in-use presets.
- Manager-owned rows expose an Edit action: it reads the full record, prefills the same form with a read-only id, and saves in place before returning to the list; built-in (non-managed) rows show neither Edit nor Delete.
- The create page holds metadata, prompt-root selection, ordered file selection, tool switches, and tool-face selection; "New preset" opens it with a visible Back action, and the list is re-read when shown again.
- Prompt-root selection prefers the Host native chooser; on Linux without zenity/kdialog, without a display, or in a remote session served by the browse backend, it falls back to the in-app directory browser (`directory.browser.dialog`) for step-by-step browsing and folder creation.
- Custom faces can be named and saved; only a selected custom face shows a delete action.

### Host service

`ctx.presetManager` (namespace `presetManager`) exposes `list`, `listToolFaces`, `createToolFace`, `deleteToolFace`, `create`, `read`, `update`, `delete`, and `listPromptCandidates`. Refusals cross the wire as `presetManager/<CODE>`, for example `PRESET_ID_INVALID`, `PRESET_ID_EXISTS`, `PRESET_IN_USE`, `PRESET_NOT_MANAGED`, `PRESET_NOT_FOUND`, `PRESET_UPDATE_INVALID`, `PROMPT_ROOT_MISSING`, `PROMPT_FILE_INVALID`, `PROMPT_FILES_EMPTY`, `TOOL_UNAVAILABLE`, `TOOL_FACE_NOT_FOUND`, `STATE_INVALID`, `STATE_WRITE_FAILED`.

## Requirements

- **DSH**: `^0.4.0-rc.1`
- **Node.js**: `^24.22.3 || >=26.13.1`
- The running profile must provide the `tools` service (model tools) and the Web client (sidebar panel). Without `tools`, the panel and Host service still work.

## Installation

Install on a target profile with the DSH plugin command (replace `<profile>`):

```sh
# From GitHub
dsh plugin --profile <profile> add github:TriSeTide/dsh-flawless-ego

# From npm
dsh plugin --profile <profile> add @trisetide/flawless-ego@0.1.4

# Local development: link an absolute path
dsh plugin --profile <profile> add link:<absolute-path>
```

This package is a standalone single-package project; after install the build outputs must exist: Host entry `lib/host/index.js` and browser entry `lib/client.js`. For a GitHub or local source install, run `pnpm install && pnpm run build && pnpm run bundle` in the package directory once (see Develop).

Equivalently, the profile `package.json` declares the dependency and the bundle row:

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

## Configuration

The only configuration field is `stateDir` (absolute directory holding the manager document), declared in `cordis.patch.yml`:

```yaml
- insert:
    - id: elysia-flawless-ego
      name: '@trisetide/flawless-ego'
      config:
        stateDir: !!js dshHomePath('flawless-ego')
```

- `stateDir` is required; a missing value fails at load.
- The default is the `flawless-ego` directory under the current harness home, beside `sessions/` and `storages/`; deleting that home removes the roster with it.
- `package.json` points `dsh.bundle.patch` at this `cordis.patch.yml` and declares the Web entry via `dsh.client`; mounting the bundle row registers the Host service and the two model tools.

## Usage

### Typical flow

1. Open the "presets" sidebar panel and check the roster and tool availability.
2. Click "New preset", fill `id`/`name`/`identity`, and pick the prompt root and ordered files.
3. Select tools, or choose a tool face and optionally save the adjusted switches as a custom face.
4. Save and verify in the list; the model can double-check with `preset_list` or create programmatically with `preset_create`.
5. To edit a manager-owned preset, click Edit on its row, adjust name, description, identity, prompts, order, or tool face, and save; its id stays unchanged. Built-in presets are read-only.
6. Delete only managed presets that no session has recorded; an in-use preset is refused with its session ids.
7. A preset affects sessions started afterward; existing sessions keep their recorded preset, and creating or editing one never switches the current session.

## Data and permissions

### State

- The manager document is `<stateDir>/presets.json`, version `2`, written atomically through a temporary file plus one rename.
- It holds `presets` (records) and `toolFaces` (custom faces). A version 1 document is read directly and upgraded on the next write.
- DSH 0.2.3-alpha.2 renamed the Office tools to Document tools (`@deepseek-ai/dsh-tool-document`, row id `tool-document`); a stored `tool-office` id is read as `tool-document` and written back on the next write.
- `stateDir` defaults to `dshHomePath('flawless-ego')` under the current harness home.

### Credentials

- This plugin declares, reads, and writes no credentials or keys; no credential entry is needed.

### Permissions and approval

- `preset_create` requires `danger-full-access`. A session already in that mode runs without a prompt; a narrower session asks through the approval seam to widen for this one call.
- The approval authorizes a direct write by the Host service; the tool runs no sandboxed command, so it is a permission decision, not a mode applied to a child process.
- Without the `sandboxPolicy` service it fails closed with `SANDBOX_POLICY_UNAVAILABLE`; a narrower session with no approval channel fails with `SANDBOX_ESCALATION_UNAVAILABLE`.
- Delete policy: a preset recorded by any session (including offline stored and archived sessions) is refused with `PRESET_IN_USE`; `force` only clears an entry whose registration is gone and never overrides the in-use check.
- Edit policy: only presets recorded in this plugin's document are editable; built-in presets declared by bundles or profiles (`standard`, `chat`, `ptc`, `minimal`, …) refuse detail reads and writes with `PRESET_NOT_MANAGED`. Editing never changes `id`, `createdAt`, or document position; prompt files are re-read and validated only when the prompt root or file list changes, so name, identity, order, and tools can still change while the prompt directory is temporarily unavailable. A failed write or registration restores the previous definition and document.
- Deleting a preset never deletes prompt files or custom tool faces; `prompt-files` only reads prompt files.

## Development

```sh
cd flawless-ego
pnpm install          # installs @deepseek-ai/dsh-* 0.4.0-rc.1 from npm
pnpm run typecheck    # tsc --noEmit
pnpm test             # vitest, 96 specs
pnpm run build        # emits lib/host/
pnpm run bundle       # emits lib/client.js for the Web shell
```

The package is standalone: it resolves the exact `0.4.0-rc.1` `@deepseek-ai/dsh-*` from npm; `tsconfig.base.json` is a local copy with all source `paths` removed; `build/` vendors the official tsdown client preset and its helpers, so `pnpm run bundle` runs without an extra checkout.

## 中文

[中文 README →](./README.md)

## License

MIT
