/**
 * Preset child that owns a preset's prompt text: it renders the configured
 * files as the complete system prompt on every assembly, and reports file
 * changes to every session the preset serves.
 *
 * Mounted in a preset's scope (never deployment-wide), so one row serves each
 * Agent composed under that preset; the change notice follows each of them
 * separately. Mirrors `@deepseek-ai/dsh-time-context`'s preset-scope handling.
 *
 * @module @trisetide/flawless-ego/prompt-files
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import type { ContextFormed } from '@deepseek-ai/dsh-llm';
declare module '@deepseek-ai/dsh-llm/types' {
    interface MessageSourceMap {
        'elysia-prompt-change': {
            kind: 'elysia-prompt-change';
        } & ContextFormed;
    }
}
/** Message source kind of the change notice. */
export declare const CHANGE_SOURCE = "elysia-prompt-change";
/** System-prompt section name this child registers. */
export declare const PROMPT_SECTION = "elysia:preset-prompt-files";
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "elysia-preset-prompt-files";
/** Registries this child contributes to. */
export declare const inject: string[];
/** One preset's prompt composition. */
export interface Config {
    /** Absolute directory holding the prompt files. */
    root: string;
    /** Ordered, root-relative file list. */
    files: string[];
    /** Short identity prefix rendered before the file bodies. */
    identity?: string;
}
/** Runtime schema for one preset's prompt composition. */
export declare const Config: z<Config>;
/**
 * Register the prompt section and the change notice for the lifetime of `ctx`.
 * @param ctx - preset- or Agent-scoped context that provides `systemPrompt`.
 * @param config - prompt root, ordered files, and optional identity prefix.
 */
export declare function apply(ctx: Context, config: Config): void;
//# sourceMappingURL=prompt-files.d.ts.map