/**
 * The one preset definition this manager builds: a `prompt-files` child that
 * owns the prompt text, the normal time context, the tool group the operator
 * configured, and the fixed compaction group.
 *
 * The tool group is built from the record's tool ids through the code-owned
 * catalog, so a stored id always resolves to the same module and configuration
 * the create page showed.
 *
 * @module @trisetide/flawless-ego/definition
 */
import type { PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry';
import type { PresetRecord } from './document.ts';
/** Subpath of this package the preset child row mounts. */
export declare const PROMPT_FILES_PLUGIN = "@trisetide/flawless-ego/prompt-files";
/** Loader row id of the optional workspace-instructions child. */
export declare const AGENT_INSTRUCTIONS_ROW_ID = "agent-instructions";
/** Loader row id of the prompt-files child. */
export declare const PROMPT_FILES_ROW_ID = "prompt-files";
/** Loader row id of the normal time context. */
export declare const TIME_CONTEXT_ROW_ID = "time-context";
/** Loader row id of the configured tool group. */
export declare const TOOLS_ROW_ID = "tools";
/** Loader row id of the fixed compaction group. */
export declare const COMPACTION_ROW_ID = "compaction";
/**
 * Build the definition registered for one persisted record.
 * @param record - validated manager-owned preset.
 * @returns the definition handed to `ctx.agentPresets.register()`.
 */
export declare function buildPresetDefinition(record: PresetRecord): PresetDefinition;
//# sourceMappingURL=definition.d.ts.map