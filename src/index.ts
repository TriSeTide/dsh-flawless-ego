/**
 * Host half of Elysium/Flawless-Ego, the preset manager: it owns a small
 * document of presets that reference prompt files on disk, registers each one as
 * a runtime preset definition, and lists/deletes them. It never creates a
 * session and never selects a preset for an existing session.
 *
 * The document also owns the preset's tool face: the tool rows its definition
 * composes, the face the operator picked, and the custom faces they defined.
 * Every offered tool is probed once per process against the live registry, so
 * the create page never shows a switch that would leave a preset unusable.
 *
 * `preset_list` and `preset_create` are ordinary global tools registered at
 * mount and disposed at unmount. They need no panel, no orchestrator, and no
 * capability core; the Chinese display names are optional metadata for the
 * orchestrator when it is present.
 *
 * @module @trisetide/flawless-ego
 */

import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { AgentPreset } from '@deepseek-ai/dsh-agent-preset-registry'
import { SessionId, type SessionHeader } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session-title/types'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-workspace'
import type {
  CustomToolFaceInput, ToolFace, ToolFaceCatalog, ToolOption,
  DeletePresetOptions, PresetDetail, PresetDraft, PresetInUseSession, PresetSummary, PresetUpdate,
  PromptCandidate, PromptPreview,
} from './types.ts'
import { PresetDocumentStore, type PresetRecord, type ToolFaceRecord } from './document.ts'
import { buildPresetDefinition } from './definition.ts'
import { PresetManagerError, describeError, type PresetErrorCode } from './errors.ts'
import { assertPresetId, assertToolFaceName, normalizeDraft, normalizeUpdate, readPromptCandidates } from './validation.ts'
import { readPromptBundle } from './prompt-source.ts'
import {
  PRESET_CREATE_NAME_ZH, PRESET_CREATE_TOOL, PRESET_LIST_NAME_ZH, PRESET_LIST_TOOL,
  buildPresetCreateTool, buildPresetListTool, sandboxPresetCreateGuard,
} from './tools.ts'
import {
  COMMON_FACES, DEFAULT_FACE_ID, DEFAULT_TOOL_IDS, TOOL_CATALOG,
  isToolModule, partitionToolIds, toolIdsForModules, toolRowsFor,
} from './tool-catalog.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    presetManager: PresetManager
  }
}

/** The composition rows this manager reads from the public preset inventory. */
interface CompositionRow {
  /** Module specifier the row names. */
  readonly moduleName: string
}

/** One preset's composition as {@link AgentPresetRegistry.compositionInventory} reports it. */
interface Composition {
  /** Preset identity. */
  readonly id: string
  /** Display name the preset published. */
  readonly name?: string
  /** Why the preset cannot compose a session, when it cannot. */
  readonly broken?: string
  /** Plugin rows in composition order. */
  readonly rows: readonly CompositionRow[]
}

/**
 * Turn a refusal into the wire failure a Remote caller discriminates on, and
 * rethrow anything else unchanged.
 * @param error - the caught failure.
 */
function fail(error: unknown): never {
  if (error instanceof PresetManagerError) {
    throw new RemoteError(`presetManager/${error.code}`, error.message, error.details)
  }
  throw error
}

/** The sessions a preset is recorded by, split by whether they are archived. */
interface InUseState {
  /** Non-archived sessions, with display titles when known. */
  readonly sessions: readonly PresetInUseSession[]
  /** Archived sessions still counted by the delete guard. */
  readonly archived: number
}

/** A mutable in-use session entry while titles are being gathered. */
interface InUseSessionEntry {
  /** Session identity. */
  readonly id: string
  /** Latest recorded title, when known. */
  title?: string
}

/**
 * How many stored session logs one usage scan reads at a time.
 *
 * Cold listings otherwise read every uncached session sequentially, so the
 * latency grows with the session count. The bound keeps one `list` request from
 * opening an unbounded number of session snapshots concurrently.
 */
const STORED_SESSION_READ_CONCURRENCY = 6

/** Recorded preset and title of one stored session, read from its own log. */
interface StoredSessionUsage {
  /** Session identity. */
  readonly id: string
  /** Preset recorded by the log, or the header default when the log is unreadable. */
  readonly preset: string | undefined
  /** Latest recorded title, when the observation supplied one. */
  readonly title?: string
  /** Whether the observation computed title projections, so no title batch is needed. */
  readonly titleRead: boolean
}

/**
 * Run async workers over a list with at most `limit` in flight, preserving the
 * caller's ability to collect results by index.
 * @param items - work items in input order.
 * @param limit - maximum concurrent workers.
 * @param worker - async body receiving each item and its index.
 */
async function forEachBounded<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0
  const run = async (): Promise<void> => {
    for (;;) {
      const index = next
      next += 1
      const item = items[index]
      if (item === undefined) return
      await worker(item, index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()))
}

/** Empty usage for a preset no session records. */
function emptyInUse(): InUseState {
  return { sessions: [], archived: 0 }
}

/** Copy internal entries into the client-facing shape. */
function publicSessions(sessions: readonly InUseSessionEntry[]): PresetInUseSession[] {
  return sessions.map(session => ({
    id: session.id,
    ...(session.title === undefined ? {} : { title: session.title }),
  }))
}

/**
 * Summary row for one manager-owned record, before the registry diagnostic is
 * added.
 * @param record - persisted manager-owned preset.
 * @param inUse - non-archived and archived sessions that record this preset.
 * @returns the display row.
 */
function managedRow(record: PresetRecord, inUse: InUseState): PresetSummary {
  const known = partitionToolIds(record.tools)
  return {
    id: record.id,
    name: record.name,
    managed: true,
    inUse: inUse.sessions.map(session => session.id),
    inUseSessions: publicSessions(inUse.sessions),
    ...(inUse.archived === 0 ? {} : { archivedInUse: inUse.archived }),
    promptRoot: record.promptRoot,
    promptFileCount: record.promptFiles.length,
    createdAt: record.createdAt,
    tools: [...record.tools],
    ...(known.unknown.length === 0 ? {} : { unknownTools: known.unknown }),
    ...(record.description === undefined ? {} : { description: record.description }),
  }
}

/** Host service owning the manager document and every registration it made. */
export class PresetManager extends TypertRemoteService {
  /** Prerequisite services: the preset roster, the Agent registry, and session reads. */
  static inject = ['agentPresets', 'agents', 'sessionProjections', 'sessionQuery']

  /** Resolves once the document is open and every owned preset is registered. */
  readonly ready: Promise<void>

  /** Whether the plugin has started disposal; late inject callbacks must stop. */
  get closed(): boolean {
    return this.disposed
  }

  private store: PresetDocumentStore | undefined
  private readonly disposers = new Map<string, () => Promise<void>>()
  private readonly pending = new Map<string, Promise<() => Promise<void>>>()
  private readonly registrationErrors = new Map<string, string>()
  private toolProbe: Promise<ReadonlyMap<string, string> | undefined> | undefined
  private toolProbeResult: ReadonlyMap<string, string> | undefined
  private disposed = false

  /**
   * @param ctx - host context carrying `agentPresets` and `agents`.
   * @param config - the state directory the manager document lives in.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'presetManager', { namespace: 'presetManager' })
    this.ready = this.start(config.stateDir)
    ctx.effect(() => () => this.disposeAll(), 'flawless-ego.registrations')
  }

  /**
   * Read the roster: every registered preset plus every manager-owned record,
   * marked with ownership, recorded use, and the activation diagnostic.
   * @returns one row per preset, manager-owned rows first in creation order.
   */
  @Remote('list')
  async list(): Promise<PresetSummary[]> {
    try {
      await this.ready
      const store = this.requireStore()
      const registry = await this.ctx.agentPresets.list()
      const index = await this.inUseIndex()
      const byId = new Map(registry.map(preset => [preset.id, preset]))
      const rows: PresetSummary[] = []
      for (const record of store.list()) {
        const registered = byId.get(record.id)
        const diagnostic = registered?.broken
          ?? this.registrationErrors.get(record.id)
          ?? (this.disposers.has(record.id) ? undefined : 'preset registration is not installed')
        rows.push({
          ...managedRow(record, index.get(record.id) ?? emptyInUse()),
          ...(diagnostic === undefined ? {} : { diagnostic }),
        })
      }
      const managedIds = new Set(store.list().map(record => record.id))
      for (const preset of registry.toSorted((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)) {
        if (managedIds.has(preset.id)) continue
        rows.push({
          ...unmanagedRow(preset, index.get(preset.id) ?? emptyInUse()),
        })
      }
      return rows
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Read every tool this deployment can compose into a preset, together with
   * the default, common, existing-preset, and custom faces.
   *
   * Each tool is probed against the live registry before it is offered, and the
   * result is kept for this Host process: a tool that cannot activate is still
   * listed, marked unavailable with its diagnostic, so nothing is dropped
   * silently.
   * @returns the tool switches and the faces built from them.
   */
  @Remote('listToolFaces')
  async listToolFaces(): Promise<ToolFaceCatalog> {
    try {
      await this.ready
      const store = this.requireStore()
      const failures = await this.probeToolAvailability()
      const options: ToolOption[] = TOOL_CATALOG.map((entry) => {
        const reason = failures?.get(entry.id)
        return {
          id: entry.id,
          module: entry.module,
          available: reason === undefined,
          ...(entry.platform === undefined ? {} : { platform: entry.platform }),
          ...(reason === undefined ? {} : { reason }),
        }
      })
      const available = new Set(options.filter(option => option.available).map(option => option.id))
      const faces: ToolFace[] = [
        {
          kind: 'default',
          id: DEFAULT_FACE_ID,
          name: '',
          tools: DEFAULT_TOOL_IDS.filter(id => available.has(id)),
        },
        ...COMMON_FACES.map(face => ({
          kind: 'common' as const,
          id: face.id,
          name: '',
          tools: face.tools.filter(id => available.has(id)),
        })),
        ...await this.existingPresetFaces(available),
        ...store.listFaces().map(record => customFace(record, available)),
      ]
      return { tools: options, faces }
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Store one custom face built from the submitted tool ids.
   * @param input - display name and tool ids from the create page's switches.
   * @returns the stored face as the page renders it.
   */
  @Remote('createToolFace')
  async createToolFace(input: CustomToolFaceInput): Promise<ToolFace> {
    try {
      await this.ready
      const store = this.requireStore()
      const name = assertToolFaceName(input.name)
      const tools = partitionToolIds(Array.isArray(input.tools) ? input.tools : [])
      const unknownTool = tools.unknown[0]
      if (unknownTool !== undefined) {
        throw new PresetManagerError('TOOL_UNKNOWN', `tool ${JSON.stringify(unknownTool)} is not in this build's catalog`, {
          toolId: unknownTool, reason: 'unknown-tool',
        })
      }
      if (tools.known.length === 0) {
        throw new PresetManagerError('TOOL_FACE_INVALID', 'a custom tool face needs at least one tool', {
          reason: 'no-tools',
        })
      }
      const taken = store.listFaces().some(face => face.name.toLowerCase() === name.toLowerCase())
      if (taken) {
        throw new PresetManagerError('TOOL_FACE_EXISTS', `a custom tool face named ${JSON.stringify(name)} already exists`, {
          reason: 'name-taken',
        })
      }
      const record: ToolFaceRecord = { id: `custom-${randomUUID().slice(0, 8)}`, name, tools: tools.known }
      await store.addFace(record)
      return customFace(record, new Set(TOOL_CATALOG.map(entry => entry.id)))
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Remove one custom face. Built-in, common, and existing-preset faces are
   * read-only. Presets that recorded the face keep the tool ids they saved.
   * @param id - custom face id.
   * @returns after the document write.
   */
  @Remote('deleteToolFace')
  async deleteToolFace(id: string): Promise<void> {
    try {
      await this.ready
      const store = this.requireStore()
      if (store.findFace(id) === undefined) {
        if (await this.isImmutableFace(id)) {
          throw new PresetManagerError('TOOL_FACE_READONLY', `tool face "${id}" belongs to a built-in family and cannot be deleted`, {
            toolFaceId: id, reason: 'read-only',
          })
        }
        throw new PresetManagerError('TOOL_FACE_NOT_FOUND', `no custom tool face "${id}" exists`, {
          toolFaceId: id, reason: 'missing',
        })
      }
      await store.removeFace(id)
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Register one new preset from a validated draft. Registration comes first and
   * the document second, so a refused definition never leaves a half-owned row.
   * @param draft - id, metadata, prompt root, ordered files, and tool ids.
   * @returns the created row.
   */
  @Remote('create')
  async create(draft: PresetDraft): Promise<PresetSummary> {
    try {
      await this.ready
      const store = this.requireStore()
      const record = await normalizeDraft(draft, store.listFaces().map(face => face.id))
      const registry = await this.ctx.agentPresets.list()
      if (store.find(record.id) !== undefined || registry.some(preset => preset.id === record.id)) {
        throw new PresetManagerError('PRESET_ID_EXISTS', `preset id "${record.id}" is already taken`, {
          presetId: record.id,
        })
      }
      const dispose = await this.registerOwned(record)
      try {
        await store.add(record)
      } catch (error: unknown) {
        await this.release(record.id, dispose)
        throw error
      }
      this.disposers.set(record.id, dispose)
      return managedRow(record, (await this.inUseIndex()).get(record.id) ?? emptyInUse())
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Read one manager-owned preset as its edit form prefills it. Bundle- and
   * profile-declared presets stay outside the manager's write surface and are
   * refused here, just like a delete or update of them.
   * @param id - preset identity.
   * @returns the full stored record, usage, and registration diagnostic.
   */
  @Remote('read')
  async read(id: string): Promise<PresetDetail> {
    try {
      await this.ready
      assertPresetId(id)
      const record = this.requireStore().find(id)
      if (record === undefined) {
        const registry = await this.ctx.agentPresets.list()
        if (registry.some(preset => preset.id === id)) {
          throw new PresetManagerError(
            'PRESET_NOT_MANAGED',
            `preset "${id}" is declared by a bundle or profile; the manager cannot edit it`,
            { presetId: id, reason: 'immutable' },
          )
        }
        throw new PresetManagerError('PRESET_NOT_FOUND', `no preset "${id}" is registered`, { presetId: id })
      }
      return await this.detailFor(record)
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Edit one manager-owned preset in place. Identity, creation time, and
   * document position are preserved; fields the update omits keep their stored
   * value. The replacement definition is registered before the document is
   * rewritten, and either step rolls back to the old definition when the other
   * fails, so the roster and the document never intentionally diverge.
   * @param id - preset identity.
   * @param update - present fields to change.
   * @returns the updated roster row.
   */
  @Remote('update')
  async update(id: string, update: PresetUpdate): Promise<PresetSummary> {
    try {
      await this.ready
      assertPresetId(id)
      const store = this.requireStore()
      const current = store.find(id)
      if (current === undefined) {
        const registry = await this.ctx.agentPresets.list()
        if (registry.some(preset => preset.id === id)) {
          throw new PresetManagerError(
            'PRESET_NOT_MANAGED',
            `preset "${id}" is declared by a bundle or profile; the manager cannot edit it`,
            { presetId: id, reason: 'immutable' },
          )
        }
        throw new PresetManagerError('PRESET_NOT_FOUND', `no preset "${id}" is registered`, { presetId: id })
      }
      const { record, changed } = await normalizeUpdate(update, current, store.listFaces().map(face => face.id))
      if (!changed) {
        return managedRow(current, (await this.inUseIndex()).get(id) ?? emptyInUse())
      }
      const wasRegistered = await this.replaceOwned(current, record)
      try {
        await store.update(record)
      } catch (error: unknown) {
        await this.rollbackWriteFailure(current, record, wasRegistered, error)
        throw error
      }
      return managedRow(record, (await this.inUseIndex()).get(record.id) ?? emptyInUse())
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Remove one manager-owned preset. A preset any session records is always
   * refused: its roster entry is what that session resumes on, whether the
   * session is live now or stored and offline. Custom tool faces are
   * independent and survive.
   * @param id - preset identity.
   * @param options - `force` also drops an entry whose registration is already gone.
   * @returns after disposal and the document write.
   */
  @Remote('delete')
  async delete(id: string, options?: DeletePresetOptions): Promise<void> {
    try {
      await this.ready
      const store = this.requireStore()
      const record = store.find(id)
      if (record === undefined) {
        const registry = await this.ctx.agentPresets.list()
        if (registry.some(preset => preset.id === id)) {
          throw new PresetManagerError(
            'PRESET_NOT_MANAGED',
            `preset "${id}" is declared by a bundle or profile; the manager cannot delete it`,
            { presetId: id },
          )
        }
        throw new PresetManagerError('PRESET_NOT_FOUND', `no preset "${id}" is registered`, { presetId: id })
      }
      const inUse = (await this.inUseIndex()).get(id) ?? emptyInUse()
      const sessionIds = inUse.sessions.map(session => session.id)
      if (sessionIds.length > 0 || inUse.archived > 0) {
        const archivedSuffix = inUse.archived === 0
          ? ''
          : `, including ${String(inUse.archived)} archived session(s)`
        const listed = sessionIds.length === 0 ? '' : `: ${sessionIds.join(', ')}`
        throw new PresetManagerError(
          'PRESET_IN_USE',
          `preset "${id}" is recorded by ${String(sessionIds.length + inUse.archived)} session(s)${archivedSuffix}${listed}`,
          { presetId: id, sessionIds, archivedSessionCount: inUse.archived },
        )
      }
      const dispose = this.disposers.get(id)
      if (dispose === undefined && options?.force !== true) {
        throw new PresetManagerError(
          'PRESET_UNREGISTERED',
          `preset "${id}" has no live registration; pass force to drop the owned entry anyway`,
          { presetId: id, reason: this.registrationErrors.get(id) ?? 'not-installed' },
        )
      }
      if (dispose !== undefined) await this.release(id, dispose)
      await store.remove(id)
      this.registrationErrors.delete(id)
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * List the Markdown files a prompt root offers.
   * @param root - absolute directory chosen through the directory picker.
   * @returns `*.md` candidates sorted by name.
   */
  @Remote('listPromptCandidates')
  async listPromptCandidates(root: string): Promise<PromptCandidate[]> {
    try {
      await this.ready
      return await readPromptCandidates(root)
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Read the prompt bundle a managed preset will inject.
   * @param id - preset identity owned by this manager.
   * @returns root, ordered files, assembled text, and missing files.
   */
  @Remote('readPrompt')
  async readPrompt(id: string): Promise<PromptPreview> {
    try {
      await this.ready
      const record = this.requireStore().find(id)
      if (record === undefined) {
        throw new PresetManagerError('PRESET_NOT_FOUND', `flawless-ego does not manage preset ${JSON.stringify(id)}`, {
          presetId: id,
        })
      }
      const bundle = readPromptBundle(record.promptRoot, record.promptFiles, record.identity)
      return {
        id: record.id,
        name: record.name,
        root: record.promptRoot,
        files: [...record.promptFiles],
        text: bundle.text,
        missing: [...bundle.missing],
      }
    } catch (error: unknown) {
      fail(error)
    }
  }

  /**
   * Build the faces that come from registered presets.
   * @param available - tool ids this deployment can compose.
   * @returns one face per preset with at least one catalog tool, filtered to
   * available tools. Composition rows outside the catalog are ignored, so these
   * faces never claim to be partial copies of an unmanaged preset.
   */
  private async existingPresetFaces(available: ReadonlySet<string>): Promise<ToolFace[]> {
    const inventory: readonly Composition[] = await this.ctx.agentPresets.compositionInventory()
    const faces: ToolFace[] = []
    for (const preset of inventory) {
      if (preset.broken !== undefined) continue
      const modules = preset.rows.map(row => row.moduleName).filter(isToolModule)
      if (modules.length === 0) continue
      const ids = toolIdsForModules(modules)
      if (ids.length === 0) continue
      const tools = ids.filter(id => available.has(id))
      if (tools.length === 0) continue
      faces.push({
        kind: 'existing',
        id: preset.id,
        name: preset.name ?? preset.id,
        tools,
      })
    }
    return faces
  }

  /**
   * Full editable view of one manager-owned record.
   * @param record - stored manager-owned preset.
   * @returns its fields, recorded usage, and current registration diagnostic.
   */
  private async detailFor(record: PresetRecord): Promise<PresetDetail> {
    const registry = await this.ctx.agentPresets.list()
    const registered = registry.find(preset => preset.id === record.id)
    const diagnostic = registered?.broken
      ?? this.registrationErrors.get(record.id)
      ?? (this.disposers.has(record.id) ? undefined : 'preset registration is not installed')
    const inUse = (await this.inUseIndex()).get(record.id) ?? emptyInUse()
    const known = partitionToolIds(record.tools)
    return {
      id: record.id,
      name: record.name,
      ...(record.description === undefined ? {} : { description: record.description }),
      identity: record.identity,
      agentInstructions: record.agentInstructions,
      promptRoot: record.promptRoot,
      promptFiles: [...record.promptFiles],
      ...(record.order === undefined ? {} : { order: record.order }),
      tools: [...record.tools],
      ...(record.toolFace === undefined ? {} : { toolFace: record.toolFace }),
      createdAt: record.createdAt,
      inUse: inUse.sessions.map(session => session.id),
      inUseSessions: publicSessions(inUse.sessions),
      ...(inUse.archived === 0 ? {} : { archivedInUse: inUse.archived }),
      ...(known.unknown.length === 0 ? {} : { unknownTools: known.unknown }),
      ...(diagnostic === undefined ? {} : { diagnostic }),
    }
  }

  /**
   * Replace the live registration of one owned preset, returning the old
   * registration when the new one is refused.
   * @param current - the stored record being replaced.
   * @param next - the validated replacement record.
   * @returns whether the old record had a live registration (and thus whether
   * a later document-write failure should restore it).
   */
  private async replaceOwned(current: PresetRecord, next: PresetRecord): Promise<boolean> {
    const pending = this.pending.get(current.id)
    if (pending !== undefined) {
      try {
        await pending
      } catch {
        // Startup recorded that registration failure; the replacement can recover it.
      }
    }
    const oldDispose = this.disposers.get(current.id)
    if (oldDispose === undefined) {
      const registry = await this.ctx.agentPresets.list()
      if (registry.some(preset => preset.id === current.id)) {
        throw new PresetManagerError(
          'PRESET_UNREGISTERED',
          `preset "${current.id}" has no live registration the manager can replace`,
          { presetId: current.id, reason: this.registrationErrors.get(current.id) ?? 'not-installed' },
        )
      }
      const dispose = await this.registerOwned(next)
      this.disposers.set(next.id, dispose)
      this.registrationErrors.delete(next.id)
      return false
    }
    await this.release(current.id, oldDispose)
    try {
      const dispose = await this.registerOwned(next)
      this.disposers.set(next.id, dispose)
      this.registrationErrors.delete(next.id)
    } catch (error: unknown) {
      await this.restoreOwned(current, error)
      throw error
    }
    return true
  }

  /**
   * Mount a stored record again after a failed replacement, keeping the
   * failure visible when even the old definition can no longer register.
   * @param record - the record that was live before the failed operation.
   * @param cause - the failure that triggered the restore.
   * @throws PresetManagerError `PRESET_REGISTER_FAILED` when the restore itself fails.
   */
  private async restoreOwned(record: PresetRecord, cause: unknown): Promise<void> {
    try {
      const dispose = await this.registerOwned(record)
      this.disposers.set(record.id, dispose)
      this.registrationErrors.delete(record.id)
    } catch (rollbackError: unknown) {
      this.registrationErrors.set(record.id, describeError(rollbackError))
      throw new PresetManagerError(
        'PRESET_REGISTER_FAILED',
        `preset "${record.id}" could not be restored after a failed update: ${describeError(rollbackError)}`,
        {
          presetId: record.id,
          reason: `update failed (${describeError(cause)}); restore failed (${describeError(rollbackError)})`,
        },
      )
    }
  }

  /**
   * Undo the registration swap when the document write fails, then leave the
   * original failure to the caller.
   * @param current - the stored record still on disk.
   * @param next - the replacement record whose registration is live.
   * @param wasRegistered - whether the old record had a live registration.
   * @param cause - the document write failure.
   */
  private async rollbackWriteFailure(
    current: PresetRecord,
    next: PresetRecord,
    wasRegistered: boolean,
    cause: unknown,
  ): Promise<void> {
    const dispose = this.disposers.get(next.id)
    if (dispose !== undefined) {
      try {
        await dispose()
        this.disposers.delete(next.id)
      } catch (error: unknown) {
        this.registrationErrors.set(next.id, describeError(error))
        throw new PresetManagerError(
          'PRESET_DISPOSE_FAILED',
          `preset "${next.id}" registration could not be rolled back after a failed document write: ${describeError(error)}`,
          { presetId: next.id, reason: `write failed (${describeError(cause)}); rollback failed (${describeError(error)})` },
        )
      }
    }
    if (wasRegistered) await this.restoreOwned(current, cause)
  }

  /**
   * Whether a face id belongs to a family the manager never deletes.
   * @param id - face id that no custom face carries.
   * @returns true for the default face, a common face, or a registered preset.
   */
  private async isImmutableFace(id: string): Promise<boolean> {
    if (id === DEFAULT_FACE_ID || COMMON_FACES.some(face => face.id === id)) return true
    const registry = await this.ctx.agentPresets.list()
    return registry.some(preset => preset.id === id)
  }

  /**
   * Probe every catalog tool against the live registry, once per process.
   *
   * A tool is usable when registering a one-row preset leaves no diagnostic:
   * the registry has already mounted the row and audited every service it
   * waits on. Results are cached because the set of Host services that can
   * satisfy a preset row is fixed for the life of the process.
   * @returns tool id to diagnostic for unusable tools, or undefined when the
   * registry refused every probe, which means the probe itself is not evidence.
   */
  private async probeToolAvailability(): Promise<ReadonlyMap<string, string> | undefined> {
    if (this.toolProbeResult !== undefined) return this.toolProbeResult
    const inFlight = this.toolProbe
    if (inFlight !== undefined) return inFlight
    const run = this.runToolProbes()
    this.toolProbe = run
    try {
      return await run
    } finally {
      this.toolProbe = undefined
    }
  }

  /** Run one registration per catalog tool and collect the refusals. */
  private async runToolProbes(): Promise<ReadonlyMap<string, string> | undefined> {
    const failures = new Map<string, string>()
    let refusedRegistrations = 0
    for (const entry of TOOL_CATALOG) {
      const probeId = `elysia-tool-probe-${randomUUID()}`
      let dispose: () => Promise<void>
      try {
        dispose = await this.ctx.agentPresets.register({
          id: probeId,
          plugins: [{
            id: 'tools',
            name: 'cordis:group',
            group: true,
            config: toolRowsFor([entry.id]),
          }],
        })
      } catch (error: unknown) {
        refusedRegistrations += 1
        failures.set(entry.id, describeError(error))
        continue
      }
      try {
        const probe = await this.ctx.agentPresets.resolve(probeId)
        if (probe.broken !== undefined) failures.set(entry.id, probe.broken)
      } catch (error: unknown) {
        failures.set(entry.id, describeError(error))
      } finally {
        try {
          await dispose()
        } catch {
          // A probe whose registration already settled owns no retained scope;
          // a rejection here leaves nothing to clean up.
        }
      }
    }
    // Every probe failing before a scope existed means the registry refused the
    // registrations themselves, not that each tool is unavailable.
    if (refusedRegistrations === TOOL_CATALOG.length) {
      this.ctx.logger.warn('flawless-ego: tool probe could not register any preset row; offering the static catalog')
      return undefined
    }
    this.toolProbeResult = failures
    return failures
  }

  /**
   * Open the document and start registering every preset it owns. Registration
   * adds each definition to the roster synchronously, so session resume can
   * resolve it; activation continues after this plugin's Loader row returns.
   * @param stateDir - the manager document directory.
   * @returns after the document opens and every registration is scheduled.
   */
  private async start(stateDir: string): Promise<void> {
    const store = await PresetDocumentStore.open(stateDir)
    this.store = store
    for (const record of store.list()) {
      const pending = this.registerOwned(record)
      this.pending.set(record.id, pending)
      void pending.then((dispose) => {
        this.pending.delete(record.id)
        if (this.disposed) return
        this.disposers.set(record.id, dispose)
        this.registrationErrors.delete(record.id)
      }, (error: unknown) => {
        this.pending.delete(record.id)
        if (!this.disposed) this.registrationErrors.set(record.id, describeError(error))
      })
    }
  }

  /**
   * Register one record and confirm the registry considers it usable.
   * @param record - validated manager-owned preset.
   * @returns the registration disposer, owned by the caller.
   */
  private async registerOwned(record: PresetRecord): Promise<() => Promise<void>> {
    let dispose: () => Promise<void>
    try {
      dispose = await this.ctx.agentPresets.register(buildPresetDefinition(record))
    } catch (error: unknown) {
      throw new PresetManagerError(
        'PRESET_REGISTER_FAILED',
        `preset "${record.id}" could not be registered: ${describeError(error)}`,
        { presetId: record.id, reason: describeError(error) },
      )
    }
    const registered = await this.ctx.agentPresets.list()
    const broken = registered.find(preset => preset.id === record.id)?.broken
    if (broken !== undefined) {
      await this.release(record.id, dispose)
      throw new PresetManagerError(
        'PRESET_REGISTER_FAILED',
        `preset "${record.id}" cannot compose a session: ${broken}`,
        { presetId: record.id, reason: broken },
      )
    }
    return dispose
  }

  /**
   * Dispose one registration, keeping the document entry when disposal fails.
   * @param id - preset identity.
   * @param dispose - the registration's disposer.
   */
  private async release(id: string, dispose: () => Promise<void>): Promise<void> {
    try {
      await dispose()
    } catch (error: unknown) {
      throw new PresetManagerError(
        'PRESET_DISPOSE_FAILED',
        `preset "${id}" registration could not be disposed: ${describeError(error)}`,
        { presetId: id, reason: describeError(error) },
      )
    }
    this.disposers.delete(id)
  }

  /**
   * Map every preset id to the sessions that record it.
   *
   * Live Agents report their current selection through the preset registry.
   * Stored sessions are not Agents, so they come from the complete logical
   * session corpus; the persisted projection cache supplies their recorded
   * preset without reading every log. A session without a cache row is read
   * from its own log, because the header only records the creation default.
   * Archived sessions still count for the delete guard but are omitted from
   * the display rows.
   * @returns preset id to live and archived session usage.
   */
  private async inUseIndex(): Promise<Map<string, InUseState>> {
    const index = new Map<string, { sessions: InUseSessionEntry[]; archived: number }>()
    const seen = new Set<string>()
    const archived = new Set<string>(this.ctx.get('workspaceRegistry')?.archivedSessionIds ?? [])
    const add = (preset: string | null | undefined, sessionId: string, title?: string): void => {
      if (preset === null || preset === undefined || preset.length === 0 || seen.has(sessionId)) return
      seen.add(sessionId)
      const entry = index.get(preset) ?? { sessions: [], archived: 0 }
      if (archived.has(sessionId)) entry.archived += 1
      else entry.sessions.push({ id: sessionId, ...(title === undefined ? {} : { title }) })
      index.set(preset, entry)
    }

    const projections = this.ctx.sessionProjections
    const live = new Set<string>()
    for (const agent of this.ctx.agents.list()) {
      live.add(agent.session.id)
      const title = projections.getProjectionsFromCache(agent.session.header, ['title'])?.values.title
      add(
        this.ctx.agentPresets.presetForSession(agent.session),
        agent.session.id,
        typeof title === 'string' && title.length > 0 ? title : undefined,
      )
    }

    const stored = (await this.ctx.sessionQuery.listSessions()).filter(record => !live.has(record.header.id))
    const usages: (StoredSessionUsage | undefined)[] = new Array(stored.length)
    const pending: { index: number; header: SessionHeader }[] = []
    for (const [index, record] of stored.entries()) {
      const cached = projections.getProjectionsFromCache(record.header, ['agentPreset', 'title'])
      const rawTitle = cached?.values.title
      const title = typeof rawTitle === 'string' && rawTitle.length > 0 ? rawTitle : undefined
      const cachedPreset = cached?.values.agentPreset
      if (typeof cachedPreset === 'string') {
        usages[index] = {
          id: record.header.id,
          preset: cachedPreset,
          ...(title === undefined ? {} : { title }),
          titleRead: false,
        }
      } else if (cachedPreset === null) {
        usages[index] = {
          id: record.header.id,
          preset: undefined,
          ...(title === undefined ? {} : { title }),
          titleRead: false,
        }
      } else {
        pending.push({ index, header: record.header })
      }
    }
    await forEachBounded(pending, STORED_SESSION_READ_CONCURRENCY, async ({ index, header }) => {
      usages[index] = await this.readStoredUsage(header)
    })

    const titleRead = new Set<string>()
    for (const usage of usages) {
      if (usage === undefined) continue
      add(usage.preset, usage.id, usage.title)
      if (usage.titleRead) titleRead.add(usage.id)
    }

    const visible = [...index.values()].flatMap(entry => entry.sessions)
    const missingTitles = [...new Set(visible
      .filter(session => session.title === undefined && !titleRead.has(session.id))
      .map(session => session.id))]
    if (missingTitles.length > 0) {
      try {
        const results = await this.ctx.sessionQuery.readTitleSnapshots(missingTitles.map(SessionId))
        const titles = new Map<string, string>()
        for (const result of results) {
          const title = result.status === 'fulfilled' ? result.value.title?.title : undefined
          if (typeof title === 'string' && title.length > 0) titles.set(result.sessionId, title)
        }
        for (const session of visible) {
          const title = titles.get(session.id)
          if (title !== undefined) session.title = title
        }
      } catch (error: unknown) {
        this.ctx.logger.warn(
          `flawless-ego: could not read titles for preset usage; listing sessions by id: ${describeError(error)}`,
        )
      }
    }

    return new Map([...index].map(([preset, entry]) => [preset, {
      sessions: publicSessions(entry.sessions),
      archived: entry.archived,
    }]))
  }

  /**
   * Read the recorded preset and title of one stored Session from its log.
   * @param header - the stored session header.
   * @returns the recorded preset with the observed title, falling back to the
   * header preset when the log cannot be observed.
   */
  private async readStoredUsage(header: SessionHeader): Promise<StoredSessionUsage> {
    try {
      using observation = await this.ctx.sessionQuery.observeSession(header.id)
      const values = observation.projections?.values
      const rawPreset = values?.agentPreset
      const rawTitle = values?.title
      return {
        id: header.id,
        preset: typeof rawPreset === 'string' ? rawPreset : header.agentPreset,
        ...(typeof rawTitle === 'string' && rawTitle.length > 0 ? { title: rawTitle } : {}),
        titleRead: observation.projections !== undefined,
      }
    } catch (error: unknown) {
      this.ctx.logger.warn(
        `flawless-ego: could not read the preset of stored session "${header.id}"; falling back to its header: ${describeError(error)}`,
      )
      return { id: header.id, preset: header.agentPreset, titleRead: false }
    }
  }

  /** The opened document; unreachable after `ready` resolves. */
  private requireStore(): PresetDocumentStore {
    if (this.store === undefined) {
      throw new PresetManagerError('STATE_INVALID', 'flawless-ego document is not open', { reason: 'not-open' })
    }
    return this.store
  }

  /** Dispose every registration this plugin made, including pending startup work. */
  private async disposeAll(): Promise<void> {
    this.disposed = true
    const pending = [...this.pending.values()]
    this.pending.clear()
    for (const registration of pending) {
      try {
        const dispose = await registration
        await dispose()
      } catch {
        // A registration that never resolved owns no live tree to dispose.
      }
    }
    const entries = [...this.disposers]
    this.disposers.clear()
    for (const [, dispose] of entries) await dispose()
  }
}

/**
 * One stored custom face as the page renders it, filtered to what this
 * deployment can compose.
 * @param record - stored custom face.
 * @param available - tool ids this deployment can compose.
 * @returns the face, marked partial when a stored tool is unavailable.
 */
function customFace(record: ToolFaceRecord, available: ReadonlySet<string>): ToolFace {
  const missing = record.tools.filter(id => !available.has(id))
  return {
    kind: 'custom',
    id: record.id,
    name: record.name,
    tools: record.tools.filter(id => available.has(id)),
    ...(missing.length === 0 ? {} : { missing, partial: true }),
  }
}

/** Row for a preset the manager does not own. */
function unmanagedRow(preset: AgentPreset, inUse: InUseState): PresetSummary {
  return {
    id: preset.id,
    managed: false,
    inUse: inUse.sessions.map(session => session.id),
    inUseSessions: publicSessions(inUse.sessions),
    ...(inUse.archived === 0 ? {} : { archivedInUse: inUse.archived }),
    ...(preset.name === undefined ? {} : { name: preset.name }),
    ...(preset.description === undefined ? {} : { description: preset.description }),
    ...(preset.broken === undefined ? {} : { diagnostic: preset.broken }),
  }
}

/** Where the manager document lives. */
export interface Config {
  /** Absolute directory holding the manager document. */
  stateDir: string
}

/** Validation for {@link Config}: a missing directory fails at load. */
export const Config: z<Config> = z.object({
  stateDir: z.string().required(),
})

/** Cordis plugin name used by loader diagnostics. */
export const name = 'flawless-ego'

/** Prerequisite services of the Host row. */
export const inject = ['agentPresets', 'agents', 'sessionProjections', 'sessionQuery']

/**
 * Display-metadata surface of the optional orchestrator. It names tools for the
 * UI only and never gates registration or visibility.
 */
interface ToolNameRegistry {
  /**
   * Register one Chinese display name for a registered tool id.
   * @param toolId - model-facing tool name.
   * @param nameZh - short Chinese display name.
   * @returns the disposer that removes the name.
   */
  registerToolName(toolId: string, nameZh: string): () => void
}

/**
 * Publish both tools' Chinese display names to the orchestrator when it is
 * present. Without it the tools keep their ids and behave identically.
 * @param ctx - host context that may carry `relentlessSword`.
 */
function registerToolNames(ctx: Context): void {
  ctx.inject(['relentlessSword'], scope => {
    const relentlessSword: ToolNameRegistry | undefined = scope.get('relentlessSword')
    if (relentlessSword === undefined) return
    scope.effect(
      () => relentlessSword.registerToolName(PRESET_CREATE_TOOL, PRESET_CREATE_NAME_ZH),
      'flawless-ego.tool-name.preset_create',
    )
    scope.effect(
      () => relentlessSword.registerToolName(PRESET_LIST_TOOL, PRESET_LIST_NAME_ZH),
      'flawless-ego.tool-name.preset_list',
    )
  })
}

/**
 * Mount the manager, register its two ordinary global tools, and wait for its
 * document and preset registrations.
 *
 * The tools service is awaited rather than probed once: a deployment may mount
 * it after this plugin, and a replacement re-runs the inject callback. The
 * panel still opens without a tools service; only the model tools are absent.
 * @param ctx - host context owning the service.
 * @param config - the state directory the manager document lives in.
 * @throws when the state directory is unusable or a registration is refused at start.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  const manager = new PresetManager(ctx, config)
  const guard = sandboxPresetCreateGuard(ctx, config.stateDir)
  const createDefinition = buildPresetCreateTool(manager, guard)
  const listDefinition = buildPresetListTool(manager)

  ctx.inject(['tools'], scoped => {
    scoped.effect(() => scoped.tools.register(createDefinition), 'flawless-ego.tool.preset_create')
    scoped.effect(() => scoped.tools.register(listDefinition), 'flawless-ego.tool.preset_list')
  })
  registerToolNames(ctx)

  // Surface document/registration failures at mount time.
  await manager.ready
}

/** Re-exported for callers that branch on the refusal code. */
export type { PresetErrorCode }
