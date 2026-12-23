/* @ts-self-types="./slatefs.d.ts" */
import { opfs_acquire_async, opfs_acquire_create, opfs_acquire, opfs_blob_list, opfs_close, opfs_delete, opfs_destroy, opfs_etag, opfs_flush, opfs_list, opfs_mtime, opfs_open, opfs_put_abort, opfs_put_begin, opfs_put_commit, opfs_put_write, opfs_read, opfs_size, opfs_stats, opfs_sweep, opfs_truncate, opfs_write } from './snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js';
import * as import1 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"
import * as import2 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"
import * as import3 from "./snippets/slatefs-web-c1407c9f2396fdd3/inline0.js"
import * as import4 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"
import * as import5 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"
import * as import6 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"
import * as import7 from "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js"


/**
 * One open database with its file system.
 */
export class Engine {
    static __wrap(ptr) {
        const obj = Object.create(Engine.prototype);
        obj.__wbg_ptr = ptr;
        EngineFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        EngineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_engine_free(ptr, 0);
    }
    /**
     * Flushes everything and closes the database.
     * @returns {Promise<any>}
     */
    close() {
        const ret = wasm.engine_close(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} fd
     * @returns {Promise<any>}
     */
    close_file(fd) {
        const ret = wasm.engine_close_file(this.__wbg_ptr, fd);
        return ret;
    }
    /**
     * Makes every write so far durable in the object store.
     * @returns {Promise<any>}
     */
    flush() {
        const ret = wasm.engine_flush(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} fd
     * @returns {Promise<any>}
     */
    fstat(fd) {
        const ret = wasm.engine_fstat(this.__wbg_ptr, fd);
        return ret;
    }
    /**
     * @param {number} fd
     * @returns {Promise<any>}
     */
    fsync(fd) {
        const ret = wasm.engine_fsync(this.__wbg_ptr, fd);
        return ret;
    }
    /**
     * @param {number} fd
     * @param {number} size
     * @returns {Promise<any>}
     */
    ftruncate(fd, size) {
        const ret = wasm.engine_ftruncate(this.__wbg_ptr, fd, size);
        return ret;
    }
    /**
     * Resolves, to whether the volume has a name index, once the index has loaded.
     * @returns {Promise<any>}
     */
    index_ready() {
        const ret = wasm.engine_index_ready(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Uint8Array | number[]} key
     * @returns {Promise<any>}
     */
    kv_delete(key) {
        const ptr0 = passArray8ToWasm0(key, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_kv_delete(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {Uint8Array | number[]} key
     * @returns {Promise<any>}
     */
    kv_get(key) {
        const ptr0 = passArray8ToWasm0(key, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_kv_get(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {Uint8Array | number[]} key
     * @param {Uint8Array | number[]} value
     * @returns {Promise<any>}
     */
    kv_put(key, value) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray8ToWasm0(key, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray8ToWasm0(value, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_kv_put(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret;
    }
    /**
     * Up to `limit` entries with `start <= key < end` (an empty `end` is no
     * bound), as `[key, value]` pairs. A value longer than `max_value` bytes is
     * cut to that length and its real length added: `[key, value, length]`.
     * @param {Uint8Array | number[]} start
     * @param {Uint8Array | number[]} end
     * @param {number} limit
     * @param {number} max_value
     * @returns {Promise<any>}
     */
    kv_scan(start, end, limit, max_value) {
        const val3 = +limit;
        const val4 = +max_value;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray8ToWasm0(start, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray8ToWasm0(end, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_kv_scan(this.__wbg_ptr, ptr0, len0, ptr1, len1, val3, val4);
        return ret;
    }
    /**
     * @param {string} existing
     * @param {string} path
     * @returns {Promise<any>}
     */
    link(existing, path) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(existing, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_link(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret;
    }
    /**
     * The objects under `prefix` in the object store: `[path, size, mtimeMs]` each.
     * @param {string} prefix
     * @returns {Promise<any>}
     */
    list_objects(prefix) {
        const ptr0 = passStringToWasm0(prefix, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_list_objects(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {string} path
     * @param {boolean} recursive
     * @param {number} mode
     * @returns {Promise<any>}
     */
    mkdir(path, recursive, mode) {
        const val2 = +recursive;
        const val3 = +mode;
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_mkdir(this.__wbg_ptr, ptr0, len0, val2, val3);
        return ret;
    }
    /**
     * Opens (creating it if needed) a database and mounts its file system.
     *
     * `config`: `{ backend: "opfs" | "memory", name, chunkSize, inlineMax,
     * writeBuffer, cacheBytes, flushIntervalMs, l0SstBytes, blobMin, nameIndex, nameIndexMax, indexSnapshot, gcIntervalSecs,
     * gcMinAgeSecs, compactorCheckpointSecs }`; all but `backend`
     * optional. Resolves to an `Engine`.
     * @param {any} config
     * @returns {Promise<any>}
     */
    static open(config) {
        const ret = wasm.engine_open(config);
        return ret;
    }
    /**
     * Opens a file; `flags` are the Linux `O_*` values. Resolves to a handle.
     * @param {string} path
     * @param {number} flags
     * @param {number} mode
     * @returns {Promise<any>}
     */
    open_file(path, flags, mode) {
        const val2 = +flags;
        const val3 = +mode;
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_open_file(this.__wbg_ptr, ptr0, len0, val2, val3);
        return ret;
    }
    /**
     * @param {number} fd
     * @param {number} offset
     * @param {number} len
     * @returns {Promise<any>}
     */
    read(fd, offset, len) {
        const ret = wasm.engine_read(this.__wbg_ptr, fd, offset, len);
        return ret;
    }
    /**
     * @param {string} path
     * @returns {Promise<any>}
     */
    read_file(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_read_file(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * Resolves to a JSON array of the entries' stats, each with its `name`.
     * @param {string} path
     * @returns {Promise<any>}
     */
    readdir(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_readdir(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {string} path
     * @returns {Promise<any>}
     */
    readlink(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_readlink(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * Removes a file, or a directory and everything under it.
     * @param {string} path
     * @returns {Promise<any>}
     */
    remove_all(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_remove_all(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {string} from
     * @param {string} to
     * @returns {Promise<any>}
     */
    rename(from, to) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(from, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(to, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_rename(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret;
    }
    /**
     * @param {string} path
     * @returns {Promise<any>}
     */
    rmdir(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_rmdir(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * Entries anywhere in the volume whose name matches `pattern` (a glob with
     * `*` or `?`, else a substring). Resolves to a JSON array of
     * `{ path, ino, kind }`, at most `limit` long.
     * @param {string} pattern
     * @param {number} limit
     * @returns {Promise<any>}
     */
    search(pattern, limit) {
        const val2 = +limit;
        const ptr0 = passStringToWasm0(pattern, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_search(this.__wbg_ptr, ptr0, len0, val2);
        return ret;
    }
    /**
     * Sets the mode and, when not NaN, the access and modification times (ms).
     * @param {string} path
     * @param {number | null | undefined} mode
     * @param {number} atime_ms
     * @param {number} mtime_ms
     * @returns {Promise<any>}
     */
    setattr(path, mode, atime_ms, mtime_ms) {
        const val2 = +(isLikeNone(mode) ? Number.MAX_SAFE_INTEGER : (mode) >>> 0);
        const val3 = +atime_ms;
        const val4 = +mtime_ms;
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_setattr(this.__wbg_ptr, ptr0, len0, val2, val3, val4);
        return ret;
    }
    /**
     * Resolves to the stat as a JSON string.
     * @param {string} path
     * @param {boolean} follow
     * @returns {Promise<any>}
     */
    stat(path, follow) {
        const val2 = +follow;
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_stat(this.__wbg_ptr, ptr0, len0, val2);
        return ret;
    }
    /**
     * A JSON string: file system counters, the LSM tree's shape, the block
     * cache, SlateDB's metrics and the object store's I/O counters.
     * @returns {string}
     */
    stats() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.engine_stats(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} target
     * @param {string} path
     * @returns {Promise<any>}
     */
    symlink(target, path) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(target, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_symlink(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret;
    }
    /**
     * Stores all buffered writes and waits until the object store has them.
     * @returns {Promise<any>}
     */
    sync() {
        const ret = wasm.engine_sync(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} path
     * @param {number} size
     * @returns {Promise<any>}
     */
    truncate(path, size) {
        const val2 = +size;
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_truncate(this.__wbg_ptr, ptr0, len0, val2);
        return ret;
    }
    /**
     * @param {string} path
     * @returns {Promise<any>}
     */
    unlink(path) {
        const ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_unlink(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {number} fd
     * @param {number} offset
     * @param {Uint8Array | number[]} data
     * @returns {Promise<any>}
     */
    write(fd, offset, data) {
        const val2 = +fd;
        const val3 = +offset;
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.engine_write(this.__wbg_ptr, val2, val3, ptr0, len0);
        return ret;
    }
    /**
     * @param {string} path
     * @param {Uint8Array | number[]} data
     * @param {number} mode
     * @returns {Promise<any>}
     */
    write_file(path, data, mode) {
        const val3 = +mode;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.engine_write_file(this.__wbg_ptr, ptr0, len0, ptr1, len1, val3);
        return ret;
    }
}
if (Symbol.dispose) Engine.prototype[Symbol.dispose] = Engine.prototype.free;

/**
 * Deletes an OPFS database directory. The database must not be open.
 * @param {string} name
 * @returns {Promise<any>}
 */
export function destroy(name) {
    const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.destroy(ptr0, len0);
    return ret;
}

export function start() {
    wasm.start();
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_boolean_get_4f1baf9a00be3c74: function(arg0) {
            const v = arg0;
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_debug_string_f249a2a76caa9a55: function(arg0, arg1) {
            const ret = debugString(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_is_undefined_be5b34249ff1fc15: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_memory_17a1178bc3328ea3: function() {
            const ret = wasm.memory;
            return ret;
        },
        __wbg___wbindgen_number_get_934b640d0889af78: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64((arg0 >>> 0) + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_7ce8eee7fd327545: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg__wbg_cb_unref_09736879a3f67559: function(arg0) {
            arg0._wbg_cb_unref();
        },
        __wbg_call_a410eb4b59ed5965: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = arg0.call(arg1, arg2);
            return ret;
        }, arguments); },
        __wbg_clearTimeout_122249a6036df0eb: function(arg0) {
            const ret = clearTimeout(arg0);
            return ret;
        },
        __wbg_engine_new: function(arg0) {
            const ret = Engine.__wrap(arg0);
            return ret;
        },
        __wbg_error_9c8a745acfbba417: function(arg0, arg1) {
            console.error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_from_eac91875c8a5ffa4: function(arg0) {
            const ret = Array.from(arg0);
            return ret;
        },
        __wbg_getRandomValues_2dd18d196cda08aa: function() { return handleError(function (arg0, arg1) {
            globalThis.crypto.getRandomValues(getArrayU8FromWasm0(arg0, arg1));
        }, arguments); },
        __wbg_getTime_edc91481cbc4cd78: function(arg0) {
            const ret = arg0.getTime();
            return ret;
        },
        __wbg_get_2080c49015e35254: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(arg0, arg1);
            return ret;
        }, arguments); },
        __wbg_get_d7176cfb76d71114: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_instanceof_Error_74e3cca0c4a69161: function(arg0) {
            let result;
            try {
                result = arg0 instanceof Error;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_length_b03a0fabb109b1e9: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_message_43d8c8f1d543a349: function(arg0) {
            const ret = arg0.message;
            return ret;
        },
        __wbg_name_d1fa514fdca6a975: function(arg0) {
            const ret = arg0.name;
            return ret;
        },
        __wbg_new_0_36d738a0c8cfac43: function() {
            const ret = new Date();
            return ret;
        },
        __wbg_new_37eb45aaf5eeb820: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_787b9fb330d55d78: function(arg0, arg1) {
            const ret = new Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_ba40181b3f24ac80: function(arg0, arg1) {
            try {
                var state0 = {a: arg0, b: arg1};
                var cb0 = (arg0, arg1) => {
                    const a = state0.a;
                    state0.a = 0;
                    try {
                        return wasm_bindgen__convert__closures_____invoke__h2947314e40897ebd(a, state0.b, arg0, arg1);
                    } finally {
                        state0.a = a;
                    }
                };
                const ret = new Promise(cb0);
                return ret;
            } finally {
                state0.a = 0;
            }
        },
        __wbg_new_from_slice_b8daf545a41c6aa0: function(arg0, arg1) {
            const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_now_463ac581d2fc7ea3: function() {
            const ret = Date.now();
            return ret;
        },
        __wbg_now_e7c6795a7f81e10f: function(arg0) {
            const ret = arg0.now();
            return ret;
        },
        __wbg_of_4cc373bef1f715a4: function(arg0, arg1, arg2) {
            const ret = Array.of(arg0, arg1, arg2);
            return ret;
        },
        __wbg_of_e7ea0fcd535c1444: function(arg0, arg1) {
            const ret = Array.of(arg0, arg1);
            return ret;
        },
        __wbg_opfs_acquire_async_60da4b3bb19ff82c: function(arg0, arg1, arg2) {
            const ret = opfs_acquire_async(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_acquire_create_15a46b7cf36343bc: function(arg0, arg1, arg2) {
            const ret = opfs_acquire_create(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_acquire_ef13308a0bb98769: function(arg0, arg1, arg2) {
            const ret = opfs_acquire(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_blob_list_209a23ff1835b868: function(arg0, arg1, arg2) {
            const ret = opfs_blob_list(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_close_a7f458c1029e9e00: function(arg0) {
            opfs_close(arg0 >>> 0);
        },
        __wbg_opfs_delete_be36223f50f0eed0: function(arg0, arg1, arg2) {
            const ret = opfs_delete(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_destroy_2a697bc3ff2266c6: function(arg0, arg1) {
            const ret = opfs_destroy(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_opfs_etag_2dbbe0eac0638e3d: function(arg0, arg1, arg2, arg3, arg4, arg5) {
            const ret = opfs_etag(arg1 >>> 0, getStringFromWasm0(arg2, arg3), arg4, arg5);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg_opfs_flush_1798d25a080b395a: function() { return handleError(function (arg0, arg1) {
            const ret = opfs_flush(arg0 >>> 0, arg1 >>> 0);
            return ret;
        }, arguments); },
        __wbg_opfs_list_ca66ce5bca803512: function(arg0, arg1, arg2) {
            const ret = opfs_list(arg0 >>> 0, getStringFromWasm0(arg1, arg2));
            return ret;
        },
        __wbg_opfs_mtime_046c12a85defe7a1: function(arg0, arg1) {
            const ret = opfs_mtime(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_opfs_open_017bb914c7d74ad1: function(arg0, arg1) {
            const ret = opfs_open(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_opfs_put_abort_69c86291bf74840f: function(arg0, arg1) {
            const ret = opfs_put_abort(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_opfs_put_begin_9eb8d537a0a9b1c6: function(arg0, arg1, arg2, arg3, arg4, arg5) {
            const ret = opfs_put_begin(arg0 >>> 0, getStringFromWasm0(arg1, arg2), arg3 >>> 0, getStringFromWasm0(arg4, arg5));
            return ret;
        },
        __wbg_opfs_put_commit_2a12e2c2673fdc21: function(arg0, arg1) {
            const ret = opfs_put_commit(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_opfs_put_write_42b6e25d0a58359b: function() { return handleError(function (arg0, arg1, arg2, arg3, arg4) {
            opfs_put_write(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, arg3 >>> 0, arg4);
        }, arguments); },
        __wbg_opfs_read_ce2c207e40c859e1: function(arg0, arg1, arg2, arg3, arg4) {
            const ret = opfs_read(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, arg3 >>> 0, arg4);
            return ret;
        },
        __wbg_opfs_size_0ac44ad9b765f9c7: function(arg0, arg1) {
            const ret = opfs_size(arg0 >>> 0, arg1 >>> 0);
            return ret;
        },
        __wbg_opfs_stats_ae526fbfa7fa496c: function(arg0) {
            const ret = opfs_stats(arg0 >>> 0);
            return ret;
        },
        __wbg_opfs_sweep_bd73990b41758df5: function(arg0) {
            const ret = opfs_sweep(arg0 >>> 0);
            return ret;
        },
        __wbg_opfs_truncate_0875cb179ddd655e: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = opfs_truncate(arg0 >>> 0, arg1 >>> 0, arg2);
            return ret;
        }, arguments); },
        __wbg_opfs_write_ab78c8e9e6a742a6: function() { return handleError(function (arg0, arg1, arg2, arg3, arg4) {
            const ret = opfs_write(arg0 >>> 0, arg1 >>> 0, arg2 >>> 0, arg3 >>> 0, arg4);
            return ret;
        }, arguments); },
        __wbg_performance_7e4e4494fdc9d07a: function(arg0) {
            const ret = arg0.performance;
            return ret;
        },
        __wbg_push_c9f4893fc209f768: function(arg0, arg1) {
            const ret = arg0.push(arg1);
            return ret;
        },
        __wbg_set_2793479888329cb6: function() { return handleError(function (arg0, arg1, arg2) {
            const ret = Reflect.set(arg0, arg1, arg2);
            return ret;
        }, arguments); },
        __wbg_static_accessor_GLOBAL_THIS_003ee833af9699fc: function() {
            const ret = typeof globalThis === 'undefined' ? undefined : globalThis;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_GLOBAL_e4293fb22cbe77da: function() {
            const ret = typeof global === 'undefined' ? undefined : global;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_SELF_53bb20457401453d: function() {
            const ret = typeof self === 'undefined' ? undefined : self;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_static_accessor_WINDOW_b5e0810bfecb7feb: function() {
            const ret = typeof window === 'undefined' ? undefined : window;
            return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
        },
        __wbg_stringify_0a0fbf2ef722380a: function() { return handleError(function (arg0) {
            const ret = JSON.stringify(arg0);
            return ret;
        }, arguments); },
        __wbindgen_generic_0000000000000001: function(arg0, arg1) {
            // Cast intrinsic for `Closure(Closure { owned: true, function: Function { arguments: [Boolean, Externref], shim_idx: 9, ret: Unit, inner_ret: Some(Unit) }, mutable: true }) -> Externref`.
            const ret = makeMutClosure(arg0, arg1, wasm_bindgen__convert__closures_____invoke__h84dfca763457c1f3);
            return ret;
        },
        __wbindgen_generic_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Closure(Closure { owned: true, function: Function { arguments: [], shim_idx: 14, ret: Unit, inner_ret: Some(Unit) }, mutable: false }) -> Externref`.
            const ret = makeClosure(arg0, arg1, wasm_bindgen__convert__closures_____invoke__h3f3c908f581f2750);
            return ret;
        },
        __wbindgen_generic_0000000000000003: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000004: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./slatefs_bg.js": import0,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import1,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import2,
        "./snippets/slatefs-web-c1407c9f2396fdd3/inline0.js": import3,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import4,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import5,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import6,
        "./snippets/slatefs-web-c1407c9f2396fdd3/js/glue.js": import7,
    };
}

function wasm_bindgen__convert__closures_____invoke__h3f3c908f581f2750(arg0, arg1) {
    wasm.wasm_bindgen__convert__closures_____invoke__h3f3c908f581f2750(arg0, arg1);
}

function wasm_bindgen__convert__closures_____invoke__h2947314e40897ebd(arg0, arg1, arg2, arg3) {
    wasm.wasm_bindgen__convert__closures_____invoke__h2947314e40897ebd(arg0, arg1, arg2, arg3);
}

function wasm_bindgen__convert__closures_____invoke__h84dfca763457c1f3(arg0, arg1, arg2, arg3) {
    wasm.wasm_bindgen__convert__closures_____invoke__h84dfca763457c1f3(arg0, arg1, arg2, arg3);
}

const EngineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_engine_free(ptr, 1));

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

const CLOSURE_DTORS = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(state => wasm.__wbindgen_destroy_closure(state.a, state.b));

function debugString(val) {
    switch (typeof val) {
        // primitive types
        case 'number':
        case 'boolean':
        case 'undefined':
        return `${val}`;
        case 'string':
        return JSON.stringify(val);
        case 'bigint':
        return `${val}n`;
        case 'symbol':
        return val.description !== undefined
            ? `Symbol(${val.description})`
            : 'Symbol';
        case 'function':
        return typeof val.name === 'string' && val.name !== ''
            ? `Function(${val.name})`
            : 'Function';
        case 'object': {
            if (val === null) {
                return 'null';
            }
            // objects
            if (Array.isArray(val)) {
                return '[' + Array.from(val, debugString).join(', ') + ']';
            }
            // errors
            if (val instanceof Error) {
                return `${val.name}: ${val.message}\n${val.stack}`;
            }

            const toStringOutput = toString.call(val);
            // Test for built-in
            const className = /\[object ([^\]]+)\]/.exec(toStringOutput)?.[1];

            // Failed to match the standard '[object ClassName]'
            if (className === undefined) {
                return toStringOutput;
            }
            if (className === 'Object') {
                // we're a user defined class or Object
                // JSON.stringify avoids problems with cycles, and is generally much
                // easier than looping through ownProperties of `val`.
                try {
                    return 'Object(' + JSON.stringify(val) + ')';
                } catch (_) {
                    return 'Object';
                }
            }
            // TODO we could test for more things here, like `Set`s and `Map`s.
            return className;
        }
        // Per MDN: 'This list of values is exhaustive.'
        // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description
    }
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function makeClosure(arg0, arg1, f) {
    const state = { a: arg0, b: arg1, cnt: 1 };
    const real = (...args) => {

        // First up with a closure we increment the internal reference
        // count. This ensures that the Rust closure environment won't
        // be deallocated while we're invoking it.
        state.cnt++;
        try {
            return f(state.a, state.b, ...args);
        } finally {
            real._wbg_cb_unref();
        }
    };
    real._wbg_cb_unref = () => {
        if (--state.cnt === 0) {
            wasm.__wbindgen_destroy_closure(state.a, state.b);
            state.a = 0;
            CLOSURE_DTORS.unregister(state);
        }
    };
    CLOSURE_DTORS.register(real, state, state);
    return real;
}

function makeMutClosure(arg0, arg1, f) {
    const state = { a: arg0, b: arg1, cnt: 1 };
    const real = (...args) => {

        // First up with a closure we increment the internal reference
        // count. This ensures that the Rust closure environment won't
        // be deallocated while we're invoking it.
        state.cnt++;
        const a = state.a;
        state.a = 0;
        try {
            return f(a, state.b, ...args);
        } finally {
            state.a = a;
            real._wbg_cb_unref();
        }
    };
    real._wbg_cb_unref = () => {
        if (--state.cnt === 0) {
            wasm.__wbindgen_destroy_closure(state.a, state.b);
            state.a = 0;
            CLOSURE_DTORS.unregister(state);
        }
    };
    CLOSURE_DTORS.register(real, state, state);
    return real;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('slatefs_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
