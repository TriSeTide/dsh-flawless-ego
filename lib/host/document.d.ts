/**
 * The manager's own persisted document: which presets this plugin owns, which
 * tool faces the operator defined, and the fields needed to rebuild each
 * definition after a restart. It is not a preset declaration —
 * `agentPresets.register()` is the only writer of roster state, and this file is
 * the manager's source of truth for re-registration.
 *
 * @module @trisetide/flawless-ego/document
 */
import type { ToolFaceRef } from './types.ts';
/** File name of the manager document inside the configured state directory. */
export declare const DOCUMENT_FILE_NAME = "presets.json";
/** Document generation this build writes. */
export declare const DOCUMENT_VERSION = 2;
/** Generations this build still reads. A v1 document has no tool faces. */
export declare const READABLE_DOCUMENT_VERSIONS: readonly number[];
/** One face the operator created; only these are deletable. */
export interface ToolFaceRecord {
    /** Generated id, stable for the face's lifetime. */
    readonly id: string;
    /** Operator-provided display name. */
    readonly name: string;
    /** Tool ids the face switches on. */
    readonly tools: readonly string[];
}
/** One manager-owned preset, exactly as the create page submitted it. */
export interface PresetRecord {
    /** Preset identity and roster key. */
    readonly id: string;
    /** Display name. */
    readonly name: string;
    /** One sentence on what the preset is for. */
    readonly description?: string;
    /** One sentence telling the model what this preset is; rendered before the files. */
    readonly identity: string;
    /** Whether this preset mounts `agent-instructions` for workspace AGENTS.md files. */
    readonly agentInstructions: boolean;
    /** Absolute directory holding the prompt files. */
    readonly promptRoot: string;
    /** Ordered, root-relative file list. */
    readonly promptFiles: readonly string[];
    /** Roster position. */
    readonly order?: number;
    /** Tool ids the preset's tool group composes. */
    readonly tools: readonly string[];
    /** Face the ids came from, when the operator picked one. */
    readonly toolFace?: ToolFaceRef;
    /** ISO timestamp of creation. */
    readonly createdAt: string;
}
/** The whole persisted document. */
export interface PresetDocument {
    /** Document generation. */
    readonly version: typeof DOCUMENT_VERSION;
    /** Manager-owned presets in creation order. */
    readonly presets: readonly PresetRecord[];
    /** Operator-defined tool faces in creation order. */
    readonly toolFaces: readonly ToolFaceRecord[];
}
/**
 * Validate a parsed document. An absent document is the empty one; a present
 * one must carry a generation this build reads and well-formed lists.
 * @param value - parsed JSON, or undefined when the file does not exist.
 * @param file - document path, used in the diagnostic.
 * @returns the validated document at this build's generation.
 */
export declare function parseDocument(value: unknown, file: string): PresetDocument;
/**
 * The manager's persisted owned-preset and tool-face list. Every mutation
 * rewrites the whole document through a temporary file and one rename, so a
 * reader never observes a partial write.
 */
export declare class PresetDocumentStore {
    private readonly file;
    private records;
    private faces;
    private constructor();
    /**
     * Open the document under one state directory, creating the directory when
     * it is absent.
     * @param stateDir - absolute directory the document lives in.
     * @returns the store over the persisted records.
     * @throws PresetManagerError `STATE_INVALID` for a non-absolute directory or a malformed document.
     */
    static open(stateDir: string): Promise<PresetDocumentStore>;
    /** The persisted path of this document. */
    get path(): string;
    /** Manager-owned records in creation order. */
    list(): readonly PresetRecord[];
    /** Operator-defined tool faces in creation order. */
    listFaces(): readonly ToolFaceRecord[];
    /**
     * Read one manager-owned record.
     * @param id - preset identity.
     * @returns the record, or undefined when the manager does not own it.
     */
    find(id: string): PresetRecord | undefined;
    /**
     * Read one operator-defined face.
     * @param id - face id.
     * @returns the face, or undefined when the operator did not create it.
     */
    findFace(id: string): ToolFaceRecord | undefined;
    /**
     * Append one record and persist the whole document.
     * @param record - the new manager-owned preset.
     * @returns after the document is durable.
     */
    add(record: PresetRecord): Promise<void>;
    /**
     * Replace one stored record in place and persist the whole document. The
     * record keeps its position in creation order and its identity; replacing an
     * id the store does not own is refused.
     * @param record - the updated manager-owned preset.
     * @returns after the document is durable.
     * @throws PresetManagerError `PRESET_NOT_FOUND` when the store has no record with that id.
     */
    update(record: PresetRecord): Promise<void>;
    /**
     * Drop one record and persist the whole document. Tool faces are independent
     * of presets, so they survive this write.
     * @param id - preset identity.
     * @returns after the document is durable.
     */
    remove(id: string): Promise<void>;
    /**
     * Append one custom face and persist the whole document.
     * @param face - the face to store.
     * @returns after the document is durable.
     */
    addFace(face: ToolFaceRecord): Promise<void>;
    /**
     * Drop one custom face and persist the whole document. Presets that named it
     * keep their tool ids.
     * @param id - face id.
     * @returns after the document is durable.
     */
    removeFace(id: string): Promise<void>;
    private commit;
}
//# sourceMappingURL=document.d.ts.map