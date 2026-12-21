/* tslint:disable */
/* eslint-disable */

/**
 * One open database with its file system.
 */
export class Engine {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Flushes everything and closes the database.
     */
    close(): Promise<any>;
    close_file(fd: number): Promise<any>;
    /**
     * Makes every write so far durable in the object store.
     */
    flush(): Promise<any>;
    fstat(fd: number): Promise<any>;
    fsync(fd: number): Promise<any>;
    ftruncate(fd: number, size: number): Promise<any>;
    /**
     * Resolves, to whether the volume has a name index, once the index has loaded.
     */
    index_ready(): Promise<any>;
    kv_delete(key: Uint8Array | number[]): Promise<any>;
    kv_get(key: Uint8Array | number[]): Promise<any>;
    kv_put(key: Uint8Array | number[], value: Uint8Array | number[]): Promise<any>;
    /**
     * Up to `limit` entries with `start <= key < end` (an empty `end` is no
     * bound), as `[key, value]` pairs. A value longer than `max_value` bytes is
     * cut to that length and its real length added: `[key, value, length]`.
     */
    kv_scan(start: Uint8Array | number[], end: Uint8Array | number[], limit: number, max_value: number): Promise<any>;
    link(existing: string, path: string): Promise<any>;
    /**
     * The objects under `prefix` in the object store: `[path, size, mtimeMs]` each.
     */
    list_objects(prefix: string): Promise<any>;
    mkdir(path: string, recursive: boolean, mode: number): Promise<any>;
    /**
     * Opens (creating it if needed) a database and mounts its file system.
     *
     * `config`: `{ backend: "opfs" | "memory", name, chunkSize, inlineMax,
     * writeBuffer, cacheBytes, flushIntervalMs, l0SstBytes, blobMin, nameIndex, nameIndexMax, indexSnapshot, gcIntervalSecs,
     * gcMinAgeSecs, compactorCheckpointSecs }`; all but `backend`
     * optional. Resolves to an `Engine`.
     */
    static open(config: any): Promise<any>;
    /**
     * Opens a file; `flags` are the Linux `O_*` values. Resolves to a handle.
     */
    open_file(path: string, flags: number, mode: number): Promise<any>;
    read(fd: number, offset: number, len: number): Promise<any>;
    read_file(path: string): Promise<any>;
    /**
     * Resolves to a JSON array of the entries' stats, each with its `name`.
     */
    readdir(path: string): Promise<any>;
    readlink(path: string): Promise<any>;
    /**
     * Removes a file, or a directory and everything under it.
     */
    remove_all(path: string): Promise<any>;
    rename(from: string, to: string): Promise<any>;
    rmdir(path: string): Promise<any>;
    /**
     * Entries anywhere in the volume whose name matches `pattern` (a glob with
     * `*` or `?`, else a substring). Resolves to a JSON array of
     * `{ path, ino, kind }`, at most `limit` long.
     */
    search(pattern: string, limit: number): Promise<any>;
    /**
     * Sets the mode and, when not NaN, the access and modification times (ms).
     */
    setattr(path: string, mode: number | null | undefined, atime_ms: number, mtime_ms: number): Promise<any>;
    /**
     * Resolves to the stat as a JSON string.
     */
    stat(path: string, follow: boolean): Promise<any>;
    /**
     * A JSON string: file system counters, the LSM tree's shape, the block
     * cache, SlateDB's metrics and the object store's I/O counters.
     */
    stats(): string;
    symlink(target: string, path: string): Promise<any>;
    /**
     * Stores all buffered writes and waits until the object store has them.
     */
    sync(): Promise<any>;
    truncate(path: string, size: number): Promise<any>;
    unlink(path: string): Promise<any>;
    write(fd: number, offset: number, data: Uint8Array | number[]): Promise<any>;
    write_file(path: string, data: Uint8Array | number[], mode: number): Promise<any>;
}

/**
 * Deletes an OPFS database directory. The database must not be open.
 */
export function destroy(name: string): Promise<any>;

export function start(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_engine_free: (a: number, b: number) => void;
    readonly destroy: (a: number, b: number) => any;
    readonly engine_close: (a: number) => any;
    readonly engine_close_file: (a: number, b: number) => any;
    readonly engine_flush: (a: number) => any;
    readonly engine_fstat: (a: number, b: number) => any;
    readonly engine_fsync: (a: number, b: number) => any;
    readonly engine_ftruncate: (a: number, b: number, c: number) => any;
    readonly engine_index_ready: (a: number) => any;
    readonly engine_kv_delete: (a: number, b: number, c: number) => any;
    readonly engine_kv_get: (a: number, b: number, c: number) => any;
    readonly engine_kv_put: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_kv_scan: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => any;
    readonly engine_link: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_list_objects: (a: number, b: number, c: number) => any;
    readonly engine_mkdir: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_open: (a: any) => any;
    readonly engine_open_file: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_read: (a: number, b: number, c: number, d: number) => any;
    readonly engine_read_file: (a: number, b: number, c: number) => any;
    readonly engine_readdir: (a: number, b: number, c: number) => any;
    readonly engine_readlink: (a: number, b: number, c: number) => any;
    readonly engine_remove_all: (a: number, b: number, c: number) => any;
    readonly engine_rename: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_rmdir: (a: number, b: number, c: number) => any;
    readonly engine_search: (a: number, b: number, c: number, d: number) => any;
    readonly engine_setattr: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly engine_stat: (a: number, b: number, c: number, d: number) => any;
    readonly engine_stats: (a: number) => [number, number];
    readonly engine_symlink: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_sync: (a: number) => any;
    readonly engine_truncate: (a: number, b: number, c: number, d: number) => any;
    readonly engine_unlink: (a: number, b: number, c: number) => any;
    readonly engine_write: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly engine_write_file: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly start: () => void;
    readonly wasm_bindgen__convert__closures_____invoke__h2947314e40897ebd: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h84dfca763457c1f3: (a: number, b: number, c: number, d: any) => void;
    readonly wasm_bindgen__convert__closures_____invoke__h3f3c908f581f2750: (a: number, b: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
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
