/**
 * Draft validation and prompt-root scanning. Every rule here answers an
 * operator mistake with a coded refusal instead of a half-registered preset:
 * the id shape, the display name, the absolute root, containment of each file,
 * and at least one non-empty body.
 *
 * @module @trisetide/flawless-ego/validation
 */
import type { PresetDraft, PromptCandidate } from './types.ts';
import type { PresetRecord } from './document.ts';
/**
 * Validate and return one preset identity.
 * @param value - submitted id.
 * @returns the id unchanged.
 * @throws PresetManagerError `PRESET_ID_INVALID` for an empty or malformed id.
 */
export declare function assertPresetId(value: string): string;
/**
 * Validate and return one display name.
 * @param value - submitted name.
 * @returns the trimmed name.
 * @throws PresetManagerError `PRESET_NAME_INVALID` for a blank name.
 */
export declare function assertPresetName(value: string): string;
/**
 * Canonicalize an absolute prompt root.
 * @param root - submitted directory.
 * @returns the real absolute path of the directory.
 * @throws PresetManagerError `PROMPT_ROOT_MISSING` when no directory exists there, `PROMPT_ROOT_INVALID` for a non-absolute path or a non-directory.
 */
export declare function resolvePromptRoot(root: string): Promise<string>;
/**
 * Store a submitted file path in its canonical form: `/` separators, no
 * leading `./`.
 * @param value - submitted root-relative path.
 * @returns the normalized relative path.
 */
export declare function normalizePromptPath(value: string): string;
/**
 * Validate a roster order.
 * @param value - submitted order.
 * @returns the finite number unchanged.
 * @throws PresetManagerError `PRESET_ORDER_INVALID` for a non-number or non-finite value.
 */
export declare function assertPresetOrder(value: unknown): number;
/** One validated prompt file. */
export interface ValidatedPromptFile {
    /** Canonical root-relative path with `/` separators. */
    readonly path: string;
    /** Current size in bytes. */
    readonly bytes: number;
    /** File contents as read for the emptiness check. */
    readonly text: string;
}
/**
 * Validate one configured file against its prompt root.
 * @param realRoot - canonical absolute root.
 * @param path - normalized root-relative path.
 * @returns the validated file, including the contents read for validation.
 * @throws PresetManagerError `PROMPT_FILE_OUTSIDE_ROOT` for traversal or a symlink escape, `PROMPT_FILE_INVALID` for anything else unusable.
 */
export declare function validatePromptFile(realRoot: string, path: string): Promise<ValidatedPromptFile>;
/**
 * Validate and return one custom face name.
 * @param value - submitted name.
 * @returns the trimmed name.
 * @throws PresetManagerError `TOOL_FACE_INVALID` for a blank name.
 */
export declare function assertToolFaceName(value: string): string;
/**
 * Validate the submitted tool ids.
 * @param value - submitted tool list, or undefined for the default face.
 * @returns the ids to persist, in submitted order.
 * @throws PresetManagerError `TOOL_UNKNOWN` for an id this build's catalog does not compose.
 */
export declare function assertToolIds(value: readonly string[] | undefined): string[];
/**
 * Validate one submitted face reference.
 * @param value - submitted `toolFace`, or undefined when the operator edited switches directly.
 * @param customFaceIds - ids of the custom faces the document holds.
 * @returns the reference, or undefined when absent.
 * @throws PresetManagerError for an unknown family, a blank id, or a missing custom face.
 */
export declare function assertToolFace(value: PresetDraft['toolFace'], customFaceIds: readonly string[]): PresetDraft['toolFace'];
/**
 * Validate one submitted draft and turn it into a persisted record.
 * @param draft - the create page's fields.
 * @param customFaceIds - ids of the custom faces the document holds.
 * @returns the record to register and persist.
 * @throws PresetManagerError for every draft rule the manager enforces.
 */
export declare function normalizeDraft(draft: PresetDraft, customFaceIds?: readonly string[]): Promise<PresetRecord>;
/**
 * Validate an edit to one manager-owned preset and apply only the present
 * fields to a copy of its record. Identity, creation time, and document order
 * are preserved unconditionally; an absent field keeps its stored value and
 * `null` clears an optional one.
 *
 * Prompt files are read only when the root or the ordered file list changes,
 * so an operator can rename a preset whose prompt directory is temporarily
 * unavailable without the update rewriting or revalidating its file references.
 * @param value - submitted update object from the Host wire.
 * @param current - the stored manager-owned record being edited.
 * @param customFaceIds - ids of the custom faces the document holds.
 * @returns the next record and whether any persisted field differs.
 * @throws PresetManagerError for malformed fields, immutable fields, unknown tools, or unusable prompt selections.
 */
export declare function normalizeUpdate(value: unknown, current: PresetRecord, customFaceIds?: readonly string[]): Promise<{
    readonly record: PresetRecord;
    readonly changed: boolean;
}>;
/**
 * List the Markdown files directly inside a prompt root.
 * @param root - submitted directory.
 * @returns `*.md` entries sorted by name, each with its size.
 * @throws PresetManagerError for a root that is not an absolute, readable directory.
 */
export declare function readPromptCandidates(root: string): Promise<PromptCandidate[]>;
//# sourceMappingURL=validation.d.ts.map