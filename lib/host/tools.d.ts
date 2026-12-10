/**
 * Model-facing tools of the preset manager: list what a preset can be built
 * from, and create one from validated parameters.
 *
 * Both tools delegate every read and write to {@link PresetToolManager}; the
 * manager remains the single owner of validation, registration, and the
 * document. `preset_create` additionally resolves the call's permission through
 * the sandbox policy so a write outside the workspace cannot happen silently.
 *
 * They are registered as ordinary global tools by the Host row and carry no
 * enable flag or private state.
 *
 * @module @trisetide/flawless-ego/tools
 */
import type { Context } from '@deepseek-ai/cordis';
import { HarnessError } from '@deepseek-ai/dsh-llm';
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools';
import type { PresetDraft, PresetSummary, ToolFaceCatalog } from './types.ts';
/** Model-facing name of the create tool. */
export declare const PRESET_CREATE_TOOL = "preset_create";
/** Model-facing name of the discovery tool. */
export declare const PRESET_LIST_TOOL = "preset_list";
/** Chinese display name of the create tool, shown by the orchestrator when present. */
export declare const PRESET_CREATE_NAME_ZH = "\u521B\u5EFA\u9884\u8BBE";
/** Chinese display name of the discovery tool, shown by the orchestrator when present. */
export declare const PRESET_LIST_NAME_ZH = "\u5217\u51FA\u9884\u8BBE";
/** The manager operations these tools read and write. */
export interface PresetToolManager {
    /** Read the merged preset roster. */
    list(): Promise<readonly PresetSummary[]>;
    /** Read the tool options and faces the create page also renders. */
    listToolFaces(): Promise<ToolFaceCatalog>;
    /** Validate, register, and persist one preset draft. */
    create(draft: PresetDraft): Promise<PresetSummary>;
}
/** What a create call intends to write, for the permission question. */
export interface PresetCreateIntent {
    /** Roster key the caller chose. */
    readonly id: string;
    /** Canonical absolute prompt root. */
    readonly promptRoot: string;
}
/**
 * Resolve one create call's permission before anything is written.
 * Throws a structured failure when permission cannot be obtained.
 */
export type PresetCreateGuard = (exec: ToolRunContext, intent: PresetCreateIntent) => Promise<void>;
/** A refused or cancelled model tool call, carrying the manager's stable code. */
export declare class PresetToolError extends HarnessError {
    /**
     * @param code - the manager refusal code, or a tool-level permission code.
     * @param message - model-actionable explanation.
     * @param options - standard `cause` chaining.
     */
    constructor(code: string, message: string, options?: ErrorOptions);
}
/**
 * Build the guard used by the shipped Host row: a preset write requires
 * `danger-full-access`, which is already satisfied when the session runs in
 * that mode and otherwise asks through the approval seam for this one call.
 * @param ctx - Host context carrying `sandboxPolicy` and optional `approval`.
 * @param stateDir - manager document directory named in the approval reason.
 * @returns the guard handed to {@link buildPresetCreateTool}.
 */
export declare function sandboxPresetCreateGuard(ctx: Context, stateDir: string): PresetCreateGuard;
/**
 * Build the create tool over one manager and permission guard.
 * @param manager - the manager that validates, registers, and persists.
 * @param guard - permission check run before the write.
 * @returns the definition registered with `ctx.tools.register()`.
 */
export declare function buildPresetCreateTool(manager: PresetToolManager, guard: PresetCreateGuard): ToolDefinition;
/**
 * Build the read-only discovery tool over one manager.
 * @param manager - the manager whose roster, catalog, and prompt roots are read.
 * @returns the definition registered with `ctx.tools.register()`.
 */
export declare function buildPresetListTool(manager: PresetToolManager): ToolDefinition;
//# sourceMappingURL=tools.d.ts.map