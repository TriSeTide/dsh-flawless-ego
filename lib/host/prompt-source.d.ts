/**
 * Reading and diffing the configured prompt files. The system-prompt section
 * and the change notice share one read, so the notice always describes the same
 * bytes the prompt will render.
 *
 * @module @trisetide/flawless-ego/prompt-source
 */
import type { PromptBundle, PromptChange, PromptFileSnapshot } from './types.ts';
/** Marker prefixed to the one line that names unreadable files. */
export declare const MISSING_FILES_MARKER = "[prompt-files]";
/** One pass over the configured files, before they are rendered. */
export interface PromptRead {
    /** Body of each file that was read, in configured order. */
    readonly bodies: readonly string[];
    /** Content identity of each file that was read, in configured order. */
    readonly snapshot: readonly PromptFileSnapshot[];
    /** Configured files that could not be read. */
    readonly missing: readonly string[];
}
/**
 * Read every configured file under one root.
 *
 * A file that cannot be read is reported in `missing` and its absent body is
 * named in the assembled text: silently dropping a configured prompt would hide
 * the operator's mistake from the model that is supposed to follow it.
 * @param root - absolute prompt root.
 * @param files - ordered root-relative paths with `/` separators.
 * @returns the bodies, content identities, and unreadable paths.
 */
export declare function readPromptFiles(root: string, files: readonly string[]): PromptRead;
/**
 * Read the configured files and assemble the system-prompt text.
 * @param root - absolute prompt root.
 * @param files - ordered root-relative paths with `/` separators.
 * @param identity - optional text rendered before the file bodies.
 * @returns the assembled text plus each file's content identity.
 */
export declare function readPromptBundle(root: string, files: readonly string[], identity?: string): PromptBundle;
/**
 * Read only the content identities of the configured files.
 * @param root - absolute prompt root.
 * @param files - ordered root-relative paths with `/` separators.
 * @returns each file's content identity, in configured order.
 */
export declare function readPromptSnapshot(root: string, files: readonly string[]): readonly PromptFileSnapshot[];
/**
 * Compare two reads of the same configured file list.
 * @param previous - content identities the session was last told about.
 * @param current - content identities just read.
 * @returns changes in configured order, with removals last; empty when nothing moved.
 */
export declare function diffPromptSnapshots(previous: readonly PromptFileSnapshot[], current: readonly PromptFileSnapshot[]): PromptChange[];
/**
 * Render the one-line change account carried by the notice.
 * @param changes - changes detected since the previous read.
 * @returns a compact clause such as `modified MEMORY.md, added NOTES.md`.
 */
export declare function describePromptChanges(changes: readonly PromptChange[]): string;
//# sourceMappingURL=prompt-source.d.ts.map