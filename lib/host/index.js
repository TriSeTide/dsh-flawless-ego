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
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { randomUUID } from 'node:crypto';
import z from '@deepseek-ai/schemastery';
import { SessionId } from '@deepseek-ai/dsh-session';
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { PresetDocumentStore } from "./document.js";
import { buildPresetDefinition } from "./definition.js";
import { PresetManagerError, describeError } from "./errors.js";
import { normalizeDraft, readPromptCandidates, assertToolFaceName } from "./validation.js";
import { readPromptBundle } from "./prompt-source.js";
import { PRESET_CREATE_NAME_ZH, PRESET_CREATE_TOOL, PRESET_LIST_NAME_ZH, PRESET_LIST_TOOL, buildPresetCreateTool, buildPresetListTool, sandboxPresetCreateGuard, } from "./tools.js";
import { COMMON_FACES, DEFAULT_FACE_ID, DEFAULT_TOOL_IDS, TOOL_CATALOG, findTool, isToolModule, partitionToolIds, toolIdsForModules, toolRowsFor, } from "./tool-catalog.js";
/**
 * Turn a refusal into the wire failure a Remote caller discriminates on, and
 * rethrow anything else unchanged.
 * @param error - the caught failure.
 */
function fail(error) {
    if (error instanceof PresetManagerError) {
        throw new RemoteError(`presetManager/${error.code}`, error.message, error.details);
    }
    throw error;
}
/** Empty usage for a preset no session records. */
function emptyInUse() {
    return { sessions: [], archived: 0 };
}
/** Copy internal entries into the client-facing shape. */
function publicSessions(sessions) {
    return sessions.map(session => ({
        id: session.id,
        ...(session.title === undefined ? {} : { title: session.title }),
    }));
}
/**
 * Summary row for one manager-owned record, before the registry diagnostic is
 * added.
 * @param record - persisted manager-owned preset.
 * @param inUse - non-archived and archived sessions that record this preset.
 * @returns the display row.
 */
function managedRow(record, inUse) {
    const known = partitionToolIds(record.tools);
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
    };
}
/** Host service owning the manager document and every registration it made. */
let PresetManager = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _list_decorators;
    let _listToolFaces_decorators;
    let _createToolFace_decorators;
    let _deleteToolFace_decorators;
    let _create_decorators;
    let _delete_decorators;
    let _listPromptCandidates_decorators;
    let _readPrompt_decorators;
    return class PresetManager extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _list_decorators = [Remote('list')];
            _listToolFaces_decorators = [Remote('listToolFaces')];
            _createToolFace_decorators = [Remote('createToolFace')];
            _deleteToolFace_decorators = [Remote('deleteToolFace')];
            _create_decorators = [Remote('create')];
            _delete_decorators = [Remote('delete')];
            _listPromptCandidates_decorators = [Remote('listPromptCandidates')];
            _readPrompt_decorators = [Remote('readPrompt')];
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listToolFaces_decorators, { kind: "method", name: "listToolFaces", static: false, private: false, access: { has: obj => "listToolFaces" in obj, get: obj => obj.listToolFaces }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _createToolFace_decorators, { kind: "method", name: "createToolFace", static: false, private: false, access: { has: obj => "createToolFace" in obj, get: obj => obj.createToolFace }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deleteToolFace_decorators, { kind: "method", name: "deleteToolFace", static: false, private: false, access: { has: obj => "deleteToolFace" in obj, get: obj => obj.deleteToolFace }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _create_decorators, { kind: "method", name: "create", static: false, private: false, access: { has: obj => "create" in obj, get: obj => obj.create }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _delete_decorators, { kind: "method", name: "delete", static: false, private: false, access: { has: obj => "delete" in obj, get: obj => obj.delete }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listPromptCandidates_decorators, { kind: "method", name: "listPromptCandidates", static: false, private: false, access: { has: obj => "listPromptCandidates" in obj, get: obj => obj.listPromptCandidates }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _readPrompt_decorators, { kind: "method", name: "readPrompt", static: false, private: false, access: { has: obj => "readPrompt" in obj, get: obj => obj.readPrompt }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        /** Prerequisite services: the preset roster, the Agent registry, and session reads. */
        static inject = ['agentPresets', 'agents', 'sessionProjections', 'sessionQuery'];
        /** Resolves once the document is open and every owned preset is registered. */
        ready = __runInitializers(this, _instanceExtraInitializers);
        /** Whether the plugin has started disposal; late inject callbacks must stop. */
        get closed() {
            return this.disposed;
        }
        store;
        disposers = new Map();
        pending = new Map();
        registrationErrors = new Map();
        toolProbe;
        toolProbeResult;
        disposed = false;
        /**
         * @param ctx - host context carrying `agentPresets` and `agents`.
         * @param config - the state directory the manager document lives in.
         */
        constructor(ctx, config) {
            super(ctx, 'presetManager', { namespace: 'presetManager' });
            this.ready = this.start(config.stateDir);
            ctx.effect(() => () => this.disposeAll(), 'flawless-ego.registrations');
        }
        /**
         * Read the roster: every registered preset plus every manager-owned record,
         * marked with ownership, recorded use, and the activation diagnostic.
         * @returns one row per preset, manager-owned rows first in creation order.
         */
        async list() {
            try {
                await this.ready;
                const store = this.requireStore();
                const registry = await this.ctx.agentPresets.list();
                const index = await this.inUseIndex();
                const byId = new Map(registry.map(preset => [preset.id, preset]));
                const rows = [];
                for (const record of store.list()) {
                    const registered = byId.get(record.id);
                    const diagnostic = registered?.broken
                        ?? this.registrationErrors.get(record.id)
                        ?? (this.disposers.has(record.id) ? undefined : 'preset registration is not installed');
                    rows.push({
                        ...managedRow(record, index.get(record.id) ?? emptyInUse()),
                        ...(diagnostic === undefined ? {} : { diagnostic }),
                    });
                }
                const managedIds = new Set(store.list().map(record => record.id));
                for (const preset of registry.toSorted((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)) {
                    if (managedIds.has(preset.id))
                        continue;
                    rows.push({
                        ...unmanagedRow(preset, index.get(preset.id) ?? emptyInUse()),
                    });
                }
                return rows;
            }
            catch (error) {
                fail(error);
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
        async listToolFaces() {
            try {
                await this.ready;
                const store = this.requireStore();
                const failures = await this.probeToolAvailability();
                const options = TOOL_CATALOG.map((entry) => {
                    const reason = failures?.get(entry.id);
                    return {
                        id: entry.id,
                        module: entry.module,
                        available: reason === undefined,
                        ...(entry.platform === undefined ? {} : { platform: entry.platform }),
                        ...(reason === undefined ? {} : { reason }),
                    };
                });
                const available = new Set(options.filter(option => option.available).map(option => option.id));
                const faces = [
                    {
                        kind: 'default',
                        id: DEFAULT_FACE_ID,
                        name: '',
                        tools: DEFAULT_TOOL_IDS.filter(id => available.has(id)),
                    },
                    ...COMMON_FACES.map(face => ({
                        kind: 'common',
                        id: face.id,
                        name: '',
                        tools: face.tools.filter(id => available.has(id)),
                    })),
                    ...await this.existingPresetFaces(available),
                    ...store.listFaces().map(record => customFace(record, available)),
                ];
                return { tools: options, faces };
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * Store one custom face built from the submitted tool ids.
         * @param input - display name and tool ids from the create page's switches.
         * @returns the stored face as the page renders it.
         */
        async createToolFace(input) {
            try {
                await this.ready;
                const store = this.requireStore();
                const name = assertToolFaceName(input.name);
                const tools = partitionToolIds(Array.isArray(input.tools) ? input.tools : []);
                const unknownTool = tools.unknown[0];
                if (unknownTool !== undefined) {
                    throw new PresetManagerError('TOOL_UNKNOWN', `tool ${JSON.stringify(unknownTool)} is not in this build's catalog`, {
                        toolId: unknownTool, reason: 'unknown-tool',
                    });
                }
                if (tools.known.length === 0) {
                    throw new PresetManagerError('TOOL_FACE_INVALID', 'a custom tool face needs at least one tool', {
                        reason: 'no-tools',
                    });
                }
                const taken = store.listFaces().some(face => face.name.toLowerCase() === name.toLowerCase());
                if (taken) {
                    throw new PresetManagerError('TOOL_FACE_EXISTS', `a custom tool face named ${JSON.stringify(name)} already exists`, {
                        reason: 'name-taken',
                    });
                }
                const record = { id: `custom-${randomUUID().slice(0, 8)}`, name, tools: tools.known };
                await store.addFace(record);
                return customFace(record, new Set(TOOL_CATALOG.map(entry => entry.id)));
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * Remove one custom face. Built-in, common, and existing-preset faces are
         * read-only. Presets that recorded the face keep the tool ids they saved.
         * @param id - custom face id.
         * @returns after the document write.
         */
        async deleteToolFace(id) {
            try {
                await this.ready;
                const store = this.requireStore();
                if (store.findFace(id) === undefined) {
                    if (await this.isImmutableFace(id)) {
                        throw new PresetManagerError('TOOL_FACE_READONLY', `tool face "${id}" belongs to a built-in family and cannot be deleted`, {
                            toolFaceId: id, reason: 'read-only',
                        });
                    }
                    throw new PresetManagerError('TOOL_FACE_NOT_FOUND', `no custom tool face "${id}" exists`, {
                        toolFaceId: id, reason: 'missing',
                    });
                }
                await store.removeFace(id);
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * Register one new preset from a validated draft. Registration comes first and
         * the document second, so a refused definition never leaves a half-owned row.
         * @param draft - id, metadata, prompt root, ordered files, and tool ids.
         * @returns the created row.
         */
        async create(draft) {
            try {
                await this.ready;
                const store = this.requireStore();
                const record = await normalizeDraft(draft, store.listFaces().map(face => face.id));
                const registry = await this.ctx.agentPresets.list();
                if (store.find(record.id) !== undefined || registry.some(preset => preset.id === record.id)) {
                    throw new PresetManagerError('PRESET_ID_EXISTS', `preset id "${record.id}" is already taken`, {
                        presetId: record.id,
                    });
                }
                const dispose = await this.registerOwned(record);
                try {
                    await store.add(record);
                }
                catch (error) {
                    await this.release(record.id, dispose);
                    throw error;
                }
                this.disposers.set(record.id, dispose);
                return managedRow(record, (await this.inUseIndex()).get(record.id) ?? emptyInUse());
            }
            catch (error) {
                fail(error);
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
        async delete(id, options) {
            try {
                await this.ready;
                const store = this.requireStore();
                const record = store.find(id);
                if (record === undefined) {
                    const registry = await this.ctx.agentPresets.list();
                    if (registry.some(preset => preset.id === id)) {
                        throw new PresetManagerError('PRESET_NOT_MANAGED', `preset "${id}" is declared by a bundle or profile; the manager cannot delete it`, { presetId: id });
                    }
                    throw new PresetManagerError('PRESET_NOT_FOUND', `no preset "${id}" is registered`, { presetId: id });
                }
                const inUse = (await this.inUseIndex()).get(id) ?? emptyInUse();
                const sessionIds = inUse.sessions.map(session => session.id);
                if (sessionIds.length > 0 || inUse.archived > 0) {
                    const archivedSuffix = inUse.archived === 0
                        ? ''
                        : `, including ${String(inUse.archived)} archived session(s)`;
                    const listed = sessionIds.length === 0 ? '' : `: ${sessionIds.join(', ')}`;
                    throw new PresetManagerError('PRESET_IN_USE', `preset "${id}" is recorded by ${String(sessionIds.length + inUse.archived)} session(s)${archivedSuffix}${listed}`, { presetId: id, sessionIds, archivedSessionCount: inUse.archived });
                }
                const dispose = this.disposers.get(id);
                if (dispose === undefined && options?.force !== true) {
                    throw new PresetManagerError('PRESET_UNREGISTERED', `preset "${id}" has no live registration; pass force to drop the owned entry anyway`, { presetId: id, reason: this.registrationErrors.get(id) ?? 'not-installed' });
                }
                if (dispose !== undefined)
                    await this.release(id, dispose);
                await store.remove(id);
                this.registrationErrors.delete(id);
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * List the Markdown files a prompt root offers.
         * @param root - absolute directory chosen through the directory picker.
         * @returns `*.md` candidates sorted by name.
         */
        async listPromptCandidates(root) {
            try {
                await this.ready;
                return await readPromptCandidates(root);
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * Read the prompt bundle a managed preset will inject.
         * @param id - preset identity owned by this manager.
         * @returns root, ordered files, assembled text, and missing files.
         */
        async readPrompt(id) {
            try {
                await this.ready;
                const record = this.requireStore().find(id);
                if (record === undefined) {
                    throw new PresetManagerError('PRESET_NOT_FOUND', `flawless-ego does not manage preset ${JSON.stringify(id)}`, {
                        presetId: id,
                    });
                }
                const bundle = readPromptBundle(record.promptRoot, record.promptFiles, record.identity);
                return {
                    id: record.id,
                    name: record.name,
                    root: record.promptRoot,
                    files: [...record.promptFiles],
                    text: bundle.text,
                    missing: [...bundle.missing],
                };
            }
            catch (error) {
                fail(error);
            }
        }
        /**
         * Build the faces that come from registered presets.
         * @param available - tool ids this deployment can compose.
         * @returns one face per preset with a tool row, filtered to available tools.
         */
        async existingPresetFaces(available) {
            const inventory = await this.ctx.agentPresets.compositionInventory();
            const faces = [];
            for (const preset of inventory) {
                if (preset.broken !== undefined)
                    continue;
                const modules = preset.rows.map(row => row.moduleName).filter(isToolModule);
                if (modules.length === 0)
                    continue;
                const mapped = toolIdsForModules(modules);
                const missing = [...mapped.missing];
                for (const id of mapped.ids) {
                    if (available.has(id))
                        continue;
                    const entry = findTool(id);
                    if (entry !== undefined && !missing.includes(entry.module))
                        missing.push(entry.module);
                }
                faces.push({
                    kind: 'existing',
                    id: preset.id,
                    name: preset.name ?? preset.id,
                    tools: mapped.ids.filter(id => available.has(id)),
                    ...(missing.length === 0 ? {} : { missing, partial: true }),
                });
            }
            return faces;
        }
        /**
         * Whether a face id belongs to a family the manager never deletes.
         * @param id - face id that no custom face carries.
         * @returns true for the default face, a common face, or a registered preset.
         */
        async isImmutableFace(id) {
            if (id === DEFAULT_FACE_ID || COMMON_FACES.some(face => face.id === id))
                return true;
            const registry = await this.ctx.agentPresets.list();
            return registry.some(preset => preset.id === id);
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
        async probeToolAvailability() {
            if (this.toolProbeResult !== undefined)
                return this.toolProbeResult;
            const inFlight = this.toolProbe;
            if (inFlight !== undefined)
                return inFlight;
            const run = this.runToolProbes();
            this.toolProbe = run;
            try {
                return await run;
            }
            finally {
                this.toolProbe = undefined;
            }
        }
        /** Run one registration per catalog tool and collect the refusals. */
        async runToolProbes() {
            const failures = new Map();
            let refusedRegistrations = 0;
            for (const entry of TOOL_CATALOG) {
                const probeId = `elysia-tool-probe-${randomUUID()}`;
                let dispose;
                try {
                    dispose = await this.ctx.agentPresets.register({
                        id: probeId,
                        plugins: [{
                                id: 'tools',
                                name: 'cordis:group',
                                group: true,
                                config: toolRowsFor([entry.id]),
                            }],
                    });
                }
                catch (error) {
                    refusedRegistrations += 1;
                    failures.set(entry.id, describeError(error));
                    continue;
                }
                try {
                    const probe = await this.ctx.agentPresets.resolve(probeId);
                    if (probe.broken !== undefined)
                        failures.set(entry.id, probe.broken);
                }
                catch (error) {
                    failures.set(entry.id, describeError(error));
                }
                finally {
                    try {
                        await dispose();
                    }
                    catch {
                        // A probe whose registration already settled owns no retained scope;
                        // a rejection here leaves nothing to clean up.
                    }
                }
            }
            // Every probe failing before a scope existed means the registry refused the
            // registrations themselves, not that each tool is unavailable.
            if (refusedRegistrations === TOOL_CATALOG.length) {
                this.ctx.logger.warn('flawless-ego: tool probe could not register any preset row; offering the static catalog');
                return undefined;
            }
            this.toolProbeResult = failures;
            return failures;
        }
        /**
         * Open the document and start registering every preset it owns. Registration
         * adds each definition to the roster synchronously, so session resume can
         * resolve it; activation continues after this plugin's Loader row returns.
         * @param stateDir - the manager document directory.
         * @returns after the document opens and every registration is scheduled.
         */
        async start(stateDir) {
            const store = await PresetDocumentStore.open(stateDir);
            this.store = store;
            for (const record of store.list()) {
                const pending = this.registerOwned(record);
                this.pending.set(record.id, pending);
                void pending.then((dispose) => {
                    this.pending.delete(record.id);
                    if (this.disposed)
                        return;
                    this.disposers.set(record.id, dispose);
                    this.registrationErrors.delete(record.id);
                }, (error) => {
                    this.pending.delete(record.id);
                    if (!this.disposed)
                        this.registrationErrors.set(record.id, describeError(error));
                });
            }
        }
        /**
         * Register one record and confirm the registry considers it usable.
         * @param record - validated manager-owned preset.
         * @returns the registration disposer, owned by the caller.
         */
        async registerOwned(record) {
            let dispose;
            try {
                dispose = await this.ctx.agentPresets.register(buildPresetDefinition(record));
            }
            catch (error) {
                throw new PresetManagerError('PRESET_REGISTER_FAILED', `preset "${record.id}" could not be registered: ${describeError(error)}`, { presetId: record.id, reason: describeError(error) });
            }
            const registered = await this.ctx.agentPresets.list();
            const broken = registered.find(preset => preset.id === record.id)?.broken;
            if (broken !== undefined) {
                await this.release(record.id, dispose);
                throw new PresetManagerError('PRESET_REGISTER_FAILED', `preset "${record.id}" cannot compose a session: ${broken}`, { presetId: record.id, reason: broken });
            }
            return dispose;
        }
        /**
         * Dispose one registration, keeping the document entry when disposal fails.
         * @param id - preset identity.
         * @param dispose - the registration's disposer.
         */
        async release(id, dispose) {
            try {
                await dispose();
            }
            catch (error) {
                throw new PresetManagerError('PRESET_DISPOSE_FAILED', `preset "${id}" registration could not be disposed: ${describeError(error)}`, { presetId: id, reason: describeError(error) });
            }
            this.disposers.delete(id);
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
        async inUseIndex() {
            const index = new Map();
            const seen = new Set();
            const archived = new Set(this.ctx.get('workspaceRegistry')?.archivedSessionIds ?? []);
            const add = (preset, sessionId, title) => {
                if (preset === null || preset === undefined || preset.length === 0 || seen.has(sessionId))
                    return;
                seen.add(sessionId);
                const entry = index.get(preset) ?? { sessions: [], archived: 0 };
                if (archived.has(sessionId))
                    entry.archived += 1;
                else
                    entry.sessions.push({ id: sessionId, ...(title === undefined ? {} : { title }) });
                index.set(preset, entry);
            };
            const projections = this.ctx.sessionProjections;
            const live = new Set();
            for (const agent of this.ctx.agents.list()) {
                live.add(agent.session.id);
                const title = projections.getProjectionsFromCache(agent.session.header, ['title'])?.values.title;
                add(this.ctx.agentPresets.presetForSession(agent.session), agent.session.id, typeof title === 'string' && title.length > 0 ? title : undefined);
            }
            for (const record of await this.ctx.sessionQuery.listSessions()) {
                if (live.has(record.header.id))
                    continue;
                const cached = projections.getProjectionsFromCache(record.header, ['agentPreset', 'title']);
                const title = cached?.values.title;
                add(await this.storedSessionPreset(record.header, cached?.values.agentPreset), record.header.id, typeof title === 'string' && title.length > 0 ? title : undefined);
            }
            const visible = [...index.values()].flatMap(entry => entry.sessions);
            const missingTitles = [...new Set(visible
                    .filter(session => session.title === undefined)
                    .map(session => session.id))];
            if (missingTitles.length > 0) {
                try {
                    const results = await this.ctx.sessionQuery.readTitleSnapshots(missingTitles.map(SessionId));
                    const titles = new Map();
                    for (const result of results) {
                        const title = result.status === 'fulfilled' ? result.value.title?.title : undefined;
                        if (typeof title === 'string' && title.length > 0)
                            titles.set(result.sessionId, title);
                    }
                    for (const session of visible) {
                        const title = titles.get(session.id);
                        if (title !== undefined)
                            session.title = title;
                    }
                }
                catch (error) {
                    this.ctx.logger.warn(`flawless-ego: could not read titles for preset usage; listing sessions by id: ${describeError(error)}`);
                }
            }
            return new Map([...index].map(([preset, entry]) => [preset, {
                    sessions: publicSessions(entry.sessions),
                    archived: entry.archived,
                }]));
        }
        /**
         * Read the preset recorded by one stored Session.
         * @param header - the stored session header.
         * @param cached - the cached preset projection value, when a cache row exists.
         * @returns the recorded preset, or undefined when the session records none.
         */
        async storedSessionPreset(header, cached) {
            if (typeof cached === 'string')
                return cached;
            if (cached === null)
                return undefined;
            try {
                const env_1 = { stack: [], error: void 0, hasError: false };
                try {
                    const observation = __addDisposableResource(env_1, await this.ctx.sessionQuery.observeSession(header.id), false);
                    const preset = observation.projections?.values.agentPreset;
                    if (typeof preset === 'string')
                        return preset;
                }
                catch (e_1) {
                    env_1.error = e_1;
                    env_1.hasError = true;
                }
                finally {
                    __disposeResources(env_1);
                }
            }
            catch (error) {
                this.ctx.logger.warn(`flawless-ego: could not read the preset of stored session "${header.id}"; falling back to its header: ${describeError(error)}`);
            }
            return header.agentPreset;
        }
        /** The opened document; unreachable after `ready` resolves. */
        requireStore() {
            if (this.store === undefined) {
                throw new PresetManagerError('STATE_INVALID', 'flawless-ego document is not open', { reason: 'not-open' });
            }
            return this.store;
        }
        /** Dispose every registration this plugin made, including pending startup work. */
        async disposeAll() {
            this.disposed = true;
            const pending = [...this.pending.values()];
            this.pending.clear();
            for (const registration of pending) {
                try {
                    const dispose = await registration;
                    await dispose();
                }
                catch {
                    // A registration that never resolved owns no live tree to dispose.
                }
            }
            const entries = [...this.disposers];
            this.disposers.clear();
            for (const [, dispose] of entries)
                await dispose();
        }
    };
})();
export { PresetManager };
/**
 * One stored custom face as the page renders it, filtered to what this
 * deployment can compose.
 * @param record - stored custom face.
 * @param available - tool ids this deployment can compose.
 * @returns the face, marked partial when a stored tool is unavailable.
 */
function customFace(record, available) {
    const missing = record.tools.filter(id => !available.has(id));
    return {
        kind: 'custom',
        id: record.id,
        name: record.name,
        tools: record.tools.filter(id => available.has(id)),
        ...(missing.length === 0 ? {} : { missing, partial: true }),
    };
}
/** Row for a preset the manager does not own. */
function unmanagedRow(preset, inUse) {
    return {
        id: preset.id,
        managed: false,
        inUse: inUse.sessions.map(session => session.id),
        inUseSessions: publicSessions(inUse.sessions),
        ...(inUse.archived === 0 ? {} : { archivedInUse: inUse.archived }),
        ...(preset.name === undefined ? {} : { name: preset.name }),
        ...(preset.description === undefined ? {} : { description: preset.description }),
        ...(preset.broken === undefined ? {} : { diagnostic: preset.broken }),
    };
}
/** Validation for {@link Config}: a missing directory fails at load. */
export const Config = z.object({
    stateDir: z.string().required(),
});
/** Cordis plugin name used by loader diagnostics. */
export const name = 'flawless-ego';
/** Prerequisite services of the Host row. */
export const inject = ['agentPresets', 'agents', 'sessionProjections', 'sessionQuery'];
/**
 * Publish both tools' Chinese display names to the orchestrator when it is
 * present. Without it the tools keep their ids and behave identically.
 * @param ctx - host context that may carry `relentlessSword`.
 */
function registerToolNames(ctx) {
    ctx.inject(['relentlessSword'], scope => {
        const relentlessSword = scope.get('relentlessSword');
        if (relentlessSword === undefined)
            return;
        scope.effect(() => relentlessSword.registerToolName(PRESET_CREATE_TOOL, PRESET_CREATE_NAME_ZH), 'flawless-ego.tool-name.preset_create');
        scope.effect(() => relentlessSword.registerToolName(PRESET_LIST_TOOL, PRESET_LIST_NAME_ZH), 'flawless-ego.tool-name.preset_list');
    });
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
export async function apply(ctx, config) {
    const manager = new PresetManager(ctx, config);
    const guard = sandboxPresetCreateGuard(ctx, config.stateDir);
    const createDefinition = buildPresetCreateTool(manager, guard);
    const listDefinition = buildPresetListTool(manager);
    ctx.inject(['tools'], scoped => {
        scoped.effect(() => scoped.tools.register(createDefinition), 'flawless-ego.tool.preset_create');
        scoped.effect(() => scoped.tools.register(listDefinition), 'flawless-ego.tool.preset_list');
    });
    registerToolNames(ctx);
    // Surface document/registration failures at mount time.
    await manager.ready;
}
//# sourceMappingURL=index.js.map