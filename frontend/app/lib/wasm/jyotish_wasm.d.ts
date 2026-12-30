/* tslint:disable */
/* eslint-disable */

/**
 * Browser-facing engine. All methods take/return the same JSON
 * contract as the REST API.
 */
export class WasmEngine {
    free(): void;
    [Symbol.dispose](): void;
    calendar(request_json: string): string;
    /**
     * Canonical web aggregate: core chart + rich panchanga + strength +
     * doshas + yogas + sphutas + bhava-chalit + Chara dasha + Moon.
     */
    chartComplete(request_json: string): string;
    chartFull(request_json: string): string;
    chartRasi(request_json: string): string;
    chartVarga(request_json: string): string;
    compatibility(request_json: string): string;
    dasha(request_json: string): string;
    /**
     * JS-value variant: returns a plain object instead of a string.
     */
    dispatchValue(endpoint: string, request: any): any;
    /**
     * Dispatch one endpoint with a JSON request string and return the
     * JSON response string.
     */
    dispatch(endpoint: string, request_json: string): string;
    /**
     * Stable endpoint list accepted by [`WasmEngine::dispatch`].
     */
    endpoints(): Array<any>;
    /**
     * `true` when the provider supplies houses (exact lagna/bhava).
     */
    hasHouses(): boolean;
    /**
     * `true` when the provider supplies drik Hindu rise/set.
     */
    hasRiseSet(): boolean;
    muhurta(request_json: string): string;
    /**
     * Electional verdict: score, quality, Tarabala, Chandrabala,
     * Disha Shoola and recommendation.
     */
    muhurthaEvaluate(request_json: string): string;
    /**
     * `provider` is the JS object described in the crate docs.
     */
    constructor(provider: any);
    panchanga(request_json: string): string;
    transits(request_json: string): string;
    /**
     * Engine crate version (for cache-busting / diagnostics).
     */
    version(): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmengine_free: (a: number, b: number) => void;
    readonly wasmengine_calendar: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_chartComplete: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_chartFull: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_chartRasi: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_chartVarga: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_compatibility: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_dasha: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_dispatch: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly wasmengine_dispatchValue: (a: number, b: number, c: number, d: any) => [number, number, number];
    readonly wasmengine_endpoints: (a: number) => any;
    readonly wasmengine_hasHouses: (a: number) => number;
    readonly wasmengine_hasRiseSet: (a: number) => number;
    readonly wasmengine_muhurta: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_muhurthaEvaluate: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_new: (a: any) => [number, number, number];
    readonly wasmengine_panchanga: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_transits: (a: number, b: number, c: number) => [number, number, number, number];
    readonly wasmengine_version: (a: number) => [number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
