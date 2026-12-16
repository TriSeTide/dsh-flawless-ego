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
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { CustomToolFaceInput, ToolFace, ToolFaceCatalog, DeletePresetOptions, PresetDetail, PresetDraft, PresetSummary, PresetUpdate, PromptCandidate, PromptPreview } from './types.ts';
import { type PresetErrorCode } from './errors.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        presetManager: PresetManager;
    }
}
/** Host service owning the manager document and every registration it made. */
export declare class PresetManager extends TypertRemoteService {
    /** Prerequisite services: the preset roster, the Agent registry, and session reads. */
    static inject: string[];
    /** Resolves once the document is open and every owned preset is registered. */
    readonly ready: Promise<void>;
    /** Whether the plugin has started disposal; late inject callbacks must stop. */
    get closed(): boolean;
    private store;
    private readonly disposers;
    private readonly pending;
    private readonly registrationErrors;
    private toolProbe;
    private toolProbeResult;
    private disposed;
    /**
     * @param ctx - host context carrying `agentPresets` and `agents`.
     * @param config - the state directory the manager document lives in.
     */
    constructor(ctx: Context, config: Config);
    /**
     * Read the roster: every registered preset plus every manager-owned record,
     * marked with ownership, recorded use, and the activation diagnostic.
     * @returns one row per preset, manager-owned rows first in creation order.
     */
    list(): Promise<PresetSummary[]>;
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
    listToolFaces(): Promise<ToolFaceCatalog>;
    /**
     * Store one custom face built from the submitted tool ids.
     * @param input - display name and tool ids from the create page's switches.
     * @returns the stored face as the page renders it.
     */
    createToolFace(input: CustomToolFaceInput): Promise<ToolFace>;
    /**
     * Remove one custom face. Built-in, common, and existing-preset faces are
     * read-only. Presets that recorded the face keep the tool ids they saved.
     * @param id - custom face id.
     * @returns after the document write.
     */
    deleteToolFace(id: string): Promise<void>;
    /**
     * Register one new preset from a validated draft. Registration comes first and
     * the document second, so a refused definition never leaves a half-owned row.
     * @param draft - id, metadata, prompt root, ordered files, and tool ids.
     * @returns the created row.
     */
    create(draft: PresetDraft): Promise<PresetSummary>;
    /**
     * Read one manager-owned preset as its edit form prefills it. Bundle- and
     * profile-declared presets stay outside the manager's write surface and are
     * refused here, just like a delete or update of them.
     * @param id - preset identity.
     * @returns the full stored record, usage, and registration diagnostic.
     */
    read(id: string): Promise<PresetDetail>;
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
    update(id: string, update: PresetUpdate): Promise<PresetSummary>;
    /**
     * Remove one manager-owned preset. A preset any session records is always
     * refused: its roster entry is what that session resumes on, whether the
     * session is live now or stored and offline. Custom tool faces are
     * independent and survive.
     * @param id - preset identity.
     * @param options - `force` also drops an entry whose registration is already gone.
     * @returns after disposal and the document write.
     */
    delete(id: string, options?: DeletePresetOptions): Promise<void>;
    /**
     * List the Markdown files a prompt root offers.
     * @param root - absolute directory chosen through the directory picker.
     * @returns `*.md` candidates sorted by name.
     */
    listPromptCandidates(root: string): Promise<PromptCandidate[]>;
    /**
     * Read the prompt bundle a managed preset will inject.
     * @param id - preset identity owned by this manager.
     * @returns root, ordered files, assembled text, and missing files.
     */
    readPrompt(id: string): Promise<PromptPreview>;
    /**
     * Build the faces that come from registered presets.
     * @param available - tool ids this deployment can compose.
     * @returns one face per preset with at least one catalog tool, filtered to
     * available tools. Composition rows outside the catalog are ignored, so these
     * faces never claim to be partial copies of an unmanaged preset.
     */
    private existingPresetFaces;
    /**
     * Full editable view of one manager-owned record.
     * @param record - stored manager-owned preset.
     * @returns its fields, recorded usage, and current registration diagnostic.
     */
    private detailFor;
    /**
     * Replace the live registration of one owned preset, returning the old
     * registration when the new one is refused.
     * @param current - the stored record being replaced.
     * @param next - the validated replacement record.
     * @returns whether the old record had a live registration (and thus whether
     * a later document-write failure should restore it).
     */
    private replaceOwned;
    /**
     * Mount a stored record again after a failed replacement, keeping the
     * failure visible when even the old definition can no longer register.
     * @param record - the record that was live before the failed operation.
     * @param cause - the failure that triggered the restore.
     * @throws PresetManagerError `PRESET_REGISTER_FAILED` when the restore itself fails.
     */
    private restoreOwned;
    /**
     * Undo the registration swap when the document write fails, then leave the
     * original failure to the caller.
     * @param current - the stored record still on disk.
     * @param next - the replacement record whose registration is live.
     * @param wasRegistered - whether the old record had a live registration.
     * @param cause - the document write failure.
     */
    private rollbackWriteFailure;
    /**
     * Whether a face id belongs to a family the manager never deletes.
     * @param id - face id that no custom face carries.
     * @returns true for the default face, a common face, or a registered preset.
     */
    private isImmutableFace;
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
    private probeToolAvailability;
    /** Run one registration per catalog tool and collect the refusals. */
    private runToolProbes;
    /**
     * Open the document and start registering every preset it owns. Registration
     * adds each definition to the roster synchronously, so session resume can
     * resolve it; activation continues after this plugin's Loader row returns.
     * @param stateDir - the manager document directory.
     * @returns after the document opens and every registration is scheduled.
     */
    private start;
    /**
     * Register one record and confirm the registry considers it usable.
     * @param record - validated manager-owned preset.
     * @returns the registration disposer, owned by the caller.
     */
    private registerOwned;
    /**
     * Dispose one registration, keeping the document entry when disposal fails.
     * @param id - preset identity.
     * @param dispose - the registration's disposer.
     */
    private release;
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
    private inUseIndex;
    /**
     * Read the recorded preset and title of one stored Session from its log.
     * @param header - the stored session header.
     * @returns the recorded preset with the observed title, falling back to the
     * header preset when the log cannot be observed.
     */
    private readStoredUsage;
    /** The opened document; unreachable after `ready` resolves. */
    private requireStore;
    /** Dispose every registration this plugin made, including pending startup work. */
    private disposeAll;
}
/** Where the manager document lives. */
export interface Config {
    /** Absolute directory holding the manager document. */
    stateDir: string;
}
/** Validation for {@link Config}: a missing directory fails at load. */
export declare const Config: z<Config>;
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "flawless-ego";
/** Prerequisite services of the Host row. */
export declare const inject: string[];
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
export declare function apply(ctx: Context, config: Config): Promise<void>;
/** Re-exported for callers that branch on the refusal code. */
export type { PresetErrorCode };
//# sourceMappingURL=index.d.ts.map