//! Bindings to `js/glue.js`.

use js_sys::Promise;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "/js/glue.js")]
extern "C" {
    pub fn rt_install(on_timer: &JsValue, on_yield: &JsValue);
    pub fn rt_arm_timer(ms: f64);
    pub fn rt_disarm_timer();
    pub fn rt_yield();
    pub fn rt_now() -> f64;

    pub fn opfs_init(memory: &JsValue);
    pub fn opfs_open(name: &str) -> Promise;
    pub fn opfs_close(id: u32);
    pub fn opfs_acquire(id: u32, path: &str) -> u32;
    pub fn opfs_acquire_async(id: u32, path: &str) -> Promise;
    pub fn opfs_size(id: u32, slot: u32) -> f64;
    pub fn opfs_mtime(id: u32, slot: u32) -> f64;
    pub fn opfs_etag(id: u32, path: &str, mtime: f64, size: f64) -> String;
    pub fn opfs_read(id: u32, slot: u32, ptr: u32, len: u32, at: f64) -> i32;
    pub fn opfs_acquire_create(id: u32, path: &str) -> Promise;
    #[wasm_bindgen(catch)]
    pub fn opfs_write(id: u32, slot: u32, ptr: u32, len: u32, at: f64) -> Result<i32, JsValue>;
    #[wasm_bindgen(catch)]
    pub fn opfs_truncate(id: u32, slot: u32, size: f64) -> Result<i32, JsValue>;
    #[wasm_bindgen(catch)]
    pub fn opfs_flush(id: u32, slot: u32) -> Result<i32, JsValue>;
    pub fn opfs_blob_list(id: u32, dir: &str) -> Promise;
    pub fn opfs_put_begin(id: u32, path: &str, mode: u32, etag: &str) -> Promise;
    #[wasm_bindgen(catch)]
    pub fn opfs_put_write(id: u32, token: u32, ptr: u32, len: u32, at: f64) -> Result<(), JsValue>;
    pub fn opfs_put_commit(id: u32, token: u32) -> Promise;
    pub fn opfs_put_abort(id: u32, token: u32) -> Promise;
    pub fn opfs_delete(id: u32, path: &str) -> Promise;
    pub fn opfs_list(id: u32, prefix: &str) -> Promise;
    pub fn opfs_sweep(id: u32) -> Promise;
    pub fn opfs_stats(id: u32) -> JsValue;
    pub fn opfs_destroy(name: &str) -> Promise;
}

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    pub fn console_error(s: &str);
    #[wasm_bindgen(js_namespace = console, js_name = log)]
    pub fn console_log(s: &str);
}
