/**
 * The tools a managed preset can compose, and the tool faces offered beside
 * them.
 *
 * The catalog is closed on purpose: every entry names a module this deployment
 * can actually mount inside a preset realm, so enabling it cannot leave the
 * preset waiting on a service no Host row provides. Tools whose host provider
 * is absent here — or that only work inside an isolated group the manager does
 * not build — stay out of the list, and the README states the exclusions.
 *
 * @module @trisetide/flawless-ego/tool-catalog
 */
import type { PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry';
/** One child plugin row of a preset definition. */
export type PresetRow = PresetDefinition['plugins'][number];
/** A Loader `disabled` expression, in the dialect `entryListProblem` accepts. */
export interface ToolDisabledExpression {
    /** JavaScript expression evaluated against the Loader context. */
    readonly __jsExpr: string;
}
/** One tool the create page can switch on. */
export interface ToolCatalogEntry {
    /** Loader row id inside the preset's tool group. */
    readonly id: string;
    /** Module specifier the row mounts. */
    readonly module: string;
    /** Configuration the row always receives. */
    readonly config?: Readonly<Record<string, unknown>>;
    /** Platform gate the row carries, so a preset never waits on a missing shell. */
    readonly disabled?: ToolDisabledExpression;
    /** Platform the row can run on, when the row is shell-specific. */
    readonly platform?: 'win32' | 'posix';
}
/** The default face: network search only, which is the shipped minimal preset. */
export declare const DEFAULT_TOOL_IDS: readonly string[];
/** Id of the built-in default face. */
export declare const DEFAULT_FACE_ID = "default";
/**
 * Tool ids earlier releases wrote into the manager document and its custom
 * faces, mapped to the id this build's catalog uses. DSH 0.2.3-alpha.2 renamed
 * the office tools: the package is `@deepseek-ai/dsh-tool-document` and the
 * row id is `tool-document`.
 */
export declare const LEGACY_TOOL_IDS: Readonly<Record<string, string>>;
/**
 * Resolve a stored tool id to its current catalog id.
 * @param id - tool id from a document, draft, or face.
 * @returns the canonical id, or the input unchanged when it names no legacy id.
 */
export declare function canonicalToolId(id: string): string;
/** Tool ids that make up the default face, resolved through the catalog. */
export declare const TOOL_CATALOG: readonly ToolCatalogEntry[];
/** One built-in face beside the default one. */
export interface CommonToolFace {
    /** Stable id the client localizes. */
    readonly id: string;
    /** Tool ids in switch order. */
    readonly tools: readonly string[];
}
/** Chat-only, search-only, search with files, and every available tool. */
export declare const COMMON_FACES: readonly CommonToolFace[];
/**
 * Read one catalog entry.
 * @param id - tool id.
 * @returns the entry, or undefined when the catalog does not know the id.
 */
export declare function findTool(id: string): ToolCatalogEntry | undefined;
/**
 * Keep only ids the catalog resolves, in the submitted order.
 * @param ids - submitted tool ids.
 * @returns the resolved ids and the ones the catalog does not know.
 */
export declare function partitionToolIds(ids: readonly string[]): {
    known: string[];
    unknown: string[];
};
/** Whether one composition row contributes a model-facing tool. */
export declare function isToolModule(moduleName: string): boolean;
/**
 * Map one preset's composition modules onto catalog ids. Modules outside the
 * catalog (workflow, schedule, plugin-manager, terminals, and other deployment
 * rows) are ignored rather than reported, so an existing-preset face never
 * claims to be a partial copy of a composition this catalog does not manage.
 * @param modules - tool module specifiers in composition order.
 * @returns resolved ids in first-seen order.
 */
export declare function toolIdsForModules(modules: readonly string[]): string[];
/**
 * Build the rows of one preset's tool group.
 * @param ids - resolved catalog ids.
 * @returns rows in the submitted order; unknown ids are skipped by the caller.
 */
export declare function toolRowsFor(ids: readonly string[]): PresetRow[];
//# sourceMappingURL=tool-catalog.d.ts.map