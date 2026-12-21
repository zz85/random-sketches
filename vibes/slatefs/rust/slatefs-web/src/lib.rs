//! SlateDB and SlateFS for the browser.
//!
//! This crate is the wasm module a dedicated worker loads. It exports one
//! [`Engine`]: a SlateDB database on an object store that lives in the browser
//! (the Origin Private File System, or memory), and a SlateFS file system in
//! that database. Every operation returns a JS promise.

mod clock;
mod glue;
pub mod opfs;
mod rt;

use bytes::Bytes;
use js_sys::{Array, Promise, Uint8Array};
use object_store::path::Path;
use object_store::ObjectStore;
use serde_json::json;
use slatedb::config::{
    CompactorOptions, GarbageCollectorDirectoryOptions, GarbageCollectorOptions, Settings,
};
use slatedb::Db;
use slatedb_common::metrics::{DefaultMetricsRecorder, MetricValue};
use slatefs::cache::LruDbCache;
use slatefs::{DirEntry, Fs, FsError, Options, SetAttr, Stat};
use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;
use wasm_bindgen::prelude::*;

fn js_error(code: &str, message: &str) -> JsValue {
    let error = js_sys::Error::new(message);
    let _ = js_sys::Reflect::set(&error, &"code".into(), &code.into());
    error.into()
}

fn fs_err(e: FsError) -> JsValue {
    js_error(e.code(), &e.to_string())
}

fn db_err(e: impl std::fmt::Display) -> JsValue {
    js_error("EIO", &e.to_string())
}

#[wasm_bindgen(start)]
pub fn start() {
    std::panic::set_hook(Box::new(|info| {
        let stack = js_sys::Reflect::get(&js_sys::Error::new("").into(), &"stack".into())
            .ok()
            .and_then(|s| s.as_string())
            .unwrap_or_default();
        let message = format!("slatefs panic: {info}\n{stack}");
        glue::console_error(&message);
        // The module is dead after a panic; the worker reports this to its client.
        let global = js_sys::global();
        let key = JsValue::from_str("__slatefs_panic");
        if js_sys::Reflect::get(&global, &key)
            .map(|v| v.is_undefined())
            .unwrap_or(true)
        {
            let _ = js_sys::Reflect::set(&global, &key, &message.into());
        }
    }));
    let on_timer = Closure::<dyn Fn()>::new(clock::on_timer).into_js_value();
    let on_yield = Closure::<dyn Fn()>::new(rt::on_yield).into_js_value();
    glue::rt_install(&on_timer, &on_yield);
    slatedb_common::clock::set_wasm_sleep(clock::sleep);
}

fn config_f64(config: &JsValue, key: &str) -> Option<f64> {
    js_sys::Reflect::get(config, &key.into())
        .ok()
        .and_then(|v| v.as_f64())
}

fn config_str(config: &JsValue, key: &str) -> Option<String> {
    js_sys::Reflect::get(config, &key.into())
        .ok()
        .and_then(|v| v.as_string())
}

fn stat_json(stat: &Stat) -> serde_json::Value {
    json!({
        "ino": stat.ino,
        "kind": stat.kind.as_str(),
        "mode": stat.mode,
        "nlink": stat.nlink,
        "uid": stat.uid,
        "gid": stat.gid,
        "size": stat.size,
        "atimeMs": stat.atime as f64 / 1e6,
        "mtimeMs": stat.mtime as f64 / 1e6,
        "ctimeMs": stat.ctime as f64 / 1e6,
        "btimeMs": stat.btime as f64 / 1e6,
        "blob": stat.blob,
    })
}

fn stat_js(stat: &Stat) -> JsValue {
    JsValue::from_str(&stat_json(stat).to_string())
}

fn entries_js(entries: &[(DirEntry, Stat)]) -> JsValue {
    let list: Vec<serde_json::Value> = entries
        .iter()
        .map(|(entry, stat)| {
            let mut v = stat_json(stat);
            v["name"] = json!(String::from_utf8_lossy(&entry.name));
            v
        })
        .collect();
    JsValue::from_str(&serde_json::Value::Array(list).to_string())
}

struct Inner {
    db: Db,
    fs: Fs,
    store: Arc<dyn ObjectStore>,
    opfs: Option<u32>,
    cache: Arc<LruDbCache>,
    metrics: Arc<DefaultMetricsRecorder>,
    closed: Cell<bool>,
}

/// One open database with its file system.
#[wasm_bindgen]
pub struct Engine {
    inner: Rc<Inner>,
}

#[wasm_bindgen]
impl Engine {
    /// Opens (creating it if needed) a database and mounts its file system.
    ///
    /// `config`: `{ backend: "opfs" | "memory", name, chunkSize, inlineMax,
    /// writeBuffer, cacheBytes, flushIntervalMs, l0SstBytes, blobMin, nameIndex, nameIndexMax, indexSnapshot, gcIntervalSecs,
    /// gcMinAgeSecs, compactorCheckpointSecs }`; all but `backend`
    /// optional. Resolves to an `Engine`.
    pub fn open(config: JsValue) -> Promise {
        rt::promise(async move {
            let backend = config_str(&config, "backend").unwrap_or_else(|| "opfs".into());
            let name = config_str(&config, "name").unwrap_or_else(|| "slatefs/default".into());
            // Files of blobMin bytes or more keep their data in plain OPFS files
            // next to the database (0 turns that off). Memory volumes have none.
            let blob_min = config_f64(&config, "blobMin").unwrap_or(1024.0 * 1024.0) as u64;
            let mut blobs: Option<Arc<dyn slatefs::BlobStore>> = None;
            let (store, opfs): (Arc<dyn ObjectStore>, Option<u32>) = match backend.as_str() {
                "memory" => (Arc::new(object_store::memory::InMemory::new()), None),
                "opfs" => {
                    let store = Arc::new(opfs::OpfsStore::open(&name).await.map_err(db_err)?);
                    let id = store.id();
                    if blob_min > 0 {
                        blobs = Some(Arc::new(opfs::OpfsBlobs::new(store.clone())));
                    }
                    (store, Some(id))
                }
                other => return Err(js_error("EINVAL", &format!("unknown backend {other}"))),
            };

            // Sized for a browser tab: a small memtable, and garbage collected
            // within minutes, since the origin's storage quota is all there is.
            let l0 = config_f64(&config, "l0SstBytes").unwrap_or(16.0 * 1024.0 * 1024.0) as usize;
            // gcIntervalSecs / gcMinAgeSecs override both (tests use short ones).
            // An object younger than the minimum age is never collected: it must
            // outlast the longest flush or compaction that is writing new SSTs.
            let gc_interval = config_f64(&config, "gcIntervalSecs");
            let gc_min_age = config_f64(&config, "gcMinAgeSecs");
            let gc_dir = |interval: u64, min_age: u64| {
                Some(GarbageCollectorDirectoryOptions {
                    interval: Some(Duration::from_secs_f64(
                        gc_interval.unwrap_or(interval as f64),
                    )),
                    min_age: Duration::from_secs_f64(gc_min_age.unwrap_or(min_age as f64)),
                    ..GarbageCollectorDirectoryOptions::default()
                })
            };
            let settings = Settings {
                flush_interval: Some(Duration::from_millis(
                    config_f64(&config, "flushIntervalMs").unwrap_or(100.0) as u64,
                )),
                l0_sst_size_bytes: l0,
                max_unflushed_bytes: l0 * 4,
                compactor_options: Some(CompactorOptions {
                    poll_interval: Duration::from_millis(250),
                    max_concurrent_compactions: 2,
                    // How long a compaction's inputs outlive it, for reads that
                    // began before it finished. Reads here take milliseconds.
                    checkpoint_lifetime: Duration::from_secs_f64(
                        config_f64(&config, "compactorCheckpointSecs").unwrap_or(60.0),
                    ),
                    ..CompactorOptions::default()
                }),
                garbage_collector_options: Some(GarbageCollectorOptions {
                    manifest_options: gc_dir(60, 300),
                    wal_options: gc_dir(30, 60),
                    compacted_options: gc_dir(60, 300),
                    compactions_options: gc_dir(60, 300),
                    ..GarbageCollectorOptions::default()
                }),
                ..Settings::default()
            };
            let cache = Arc::new(LruDbCache::new(
                config_f64(&config, "cacheBytes").unwrap_or(64.0 * 1024.0 * 1024.0) as u64,
            ));
            let metrics = Arc::new(DefaultMetricsRecorder::new());
            let clock = Arc::new(clock::WebClock);
            let db = Db::builder("db", store.clone())
                .with_settings(settings)
                .with_system_clock(clock.clone())
                .with_db_cache(cache.clone(), 0)
                .with_metrics_recorder(metrics.clone())
                .with_merge_operator(Arc::new(slatefs::ChunkMerge))
                .build()
                .await
                .map_err(db_err)?;

            let defaults = Options::default();
            let options = Options {
                chunk_size: config_f64(&config, "chunkSize")
                    .map_or(defaults.chunk_size, |v| v as u32),
                inline_max: config_f64(&config, "inlineMax")
                    .map_or(defaults.inline_max, |v| v as u32),
                write_buffer: config_f64(&config, "writeBuffer")
                    .map_or(defaults.write_buffer, |v| v as usize),
                blob_min: blob_min.max(1),
                name_index: js_sys::Reflect::get(&config, &"nameIndex".into())
                    .ok()
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true),
                name_index_max: config_f64(&config, "nameIndexMax")
                    .map_or(defaults.name_index_max, |v| v as usize),
                index_snapshot: js_sys::Reflect::get(&config, &"indexSnapshot".into())
                    .ok()
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true),
                ..defaults
            };
            let fs = match blobs {
                Some(blobs) => Fs::mount_with_blobs(db.clone(), clock, options, blobs).await,
                None => Fs::mount(db.clone(), clock, options).await,
            }
            .map_err(fs_err)?;
            let inner = Rc::new(Inner {
                db,
                fs,
                store,
                opfs,
                cache,
                metrics,
                closed: Cell::new(false),
            });

            // Housekeeping: stores idle files' buffered writes, deletes dead chunks.
            let background = inner.clone();
            rt::spawn_local(async move {
                while !background.closed.get() {
                    clock::sleep(Duration::from_millis(250)).await;
                    if background.closed.get() {
                        break;
                    }
                    if let Err(e) = background.fs.tick().await {
                        glue::console_error(&format!("slatefs housekeeping: {e}"));
                    }
                }
            });
            Ok(JsValue::from(Engine { inner }))
        })
    }

    /// Flushes everything and closes the database.
    pub fn close(&self) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            if inner.closed.replace(true) {
                return Ok(JsValue::UNDEFINED);
            }
            inner.fs.unmount().await.map_err(fs_err)?;
            inner.db.close().await.map_err(db_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    // ------------------------------------------------------------ key-value

    pub fn kv_get(&self, key: Vec<u8>) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            Ok(match inner.db.get(&key).await.map_err(db_err)? {
                Some(value) => Uint8Array::from(&value[..]).into(),
                None => JsValue::UNDEFINED,
            })
        })
    }

    pub fn kv_put(&self, key: Vec<u8>, value: Vec<u8>) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner
                .db
                .put_bytes(Bytes::from(key), Bytes::from(value))
                .await
                .map_err(db_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn kv_delete(&self, key: Vec<u8>) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.db.delete(&key).await.map_err(db_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Up to `limit` entries with `start <= key < end` (an empty `end` is no
    /// bound), as `[key, value]` pairs. A value longer than `max_value` bytes is
    /// cut to that length and its real length added: `[key, value, length]`.
    pub fn kv_scan(&self, start: Vec<u8>, end: Vec<u8>, limit: u32, max_value: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let mut iter = if end.is_empty() {
                inner.db.scan(start..).await
            } else {
                inner.db.scan(start..end).await
            }
            .map_err(db_err)?;
            let out = Array::new();
            while out.length() < limit {
                let Some(kv) = iter.next().await.map_err(db_err)? else {
                    break;
                };
                let key = Uint8Array::from(&kv.key[..]);
                if kv.value.len() > max_value as usize {
                    let head = Uint8Array::from(&kv.value[..max_value as usize]);
                    out.push(&Array::of3(
                        &key,
                        &head,
                        &JsValue::from_f64(kv.value.len() as f64),
                    ));
                } else {
                    out.push(&Array::of2(&key, &Uint8Array::from(&kv.value[..])));
                }
            }
            Ok(out.into())
        })
    }

    /// Makes every write so far durable in the object store.
    pub fn flush(&self) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.db.flush().await.map_err(db_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    // ---------------------------------------------------------- file system

    /// Resolves to the stat as a JSON string.
    pub fn stat(&self, path: String, follow: bool) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let stat = if follow {
                inner.fs.stat(&path).await
            } else {
                inner.fs.lstat(&path).await
            };
            Ok(stat_js(&stat.map_err(fs_err)?))
        })
    }

    /// Resolves to a JSON array of the entries' stats, each with its `name`.
    pub fn readdir(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let entries = inner.fs.readdir_path(&path).await.map_err(fs_err)?;
            Ok(entries_js(&entries))
        })
    }

    pub fn mkdir(&self, path: String, recursive: bool, mode: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            if recursive {
                inner.fs.mkdir_all(&path, mode).await.map_err(fs_err)?;
            } else {
                inner.fs.mkdir_path(&path, mode).await.map_err(fs_err)?;
            }
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn read_file(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let data = inner.fs.read_file(&path).await.map_err(fs_err)?;
            Ok(Uint8Array::from(&data[..]).into())
        })
    }

    pub fn write_file(&self, path: String, data: Vec<u8>, mode: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner
                .fs
                .write_file(&path, Bytes::from(data), mode)
                .await
                .map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn unlink(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.unlink_path(&path).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn rmdir(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.rmdir_path(&path).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Removes a file, or a directory and everything under it.
    pub fn remove_all(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.remove_all(&path).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn rename(&self, from: String, to: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.rename_path(&from, &to).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn link(&self, existing: String, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.link_path(&existing, &path).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn symlink(&self, target: String, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner
                .fs
                .symlink_path(&target, &path)
                .await
                .map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn readlink(&self, path: String) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let target = inner.fs.readlink_path(&path).await.map_err(fs_err)?;
            Ok(JsValue::from_str(&String::from_utf8_lossy(&target)))
        })
    }

    pub fn truncate(&self, path: String, size: f64) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner
                .fs
                .truncate_path(&path, size as u64)
                .await
                .map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Sets the mode and, when not NaN, the access and modification times (ms).
    pub fn setattr(
        &self,
        path: String,
        mode: Option<u32>,
        atime_ms: f64,
        mtime_ms: f64,
    ) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let ns = |ms: f64| (!ms.is_nan()).then_some((ms * 1e6) as i64);
            let attr = SetAttr {
                mode,
                atime: ns(atime_ms),
                mtime: ns(mtime_ms),
                ..SetAttr::default()
            };
            let stat = inner.fs.setattr_path(&path, attr).await.map_err(fs_err)?;
            Ok(stat_js(&stat))
        })
    }

    /// Opens a file; `flags` are the Linux `O_*` values. Resolves to a handle.
    pub fn open_file(&self, path: String, flags: u32, mode: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let fd = inner
                .fs
                .open_path(&path, flags, mode)
                .await
                .map_err(fs_err)?;
            Ok(JsValue::from_f64(fd as f64))
        })
    }

    pub fn read(&self, fd: f64, offset: f64, len: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let data = inner
                .fs
                .read(fd as u64, offset as u64, len as usize)
                .await
                .map_err(fs_err)?;
            Ok(Uint8Array::from(&data[..]).into())
        })
    }

    pub fn write(&self, fd: f64, offset: f64, data: Vec<u8>) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            let n = inner
                .fs
                .write(fd as u64, offset as u64, Bytes::from(data))
                .await
                .map_err(fs_err)?;
            Ok(JsValue::from_f64(n as f64))
        })
    }

    pub fn close_file(&self, fd: f64) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.close(fd as u64).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn fsync(&self, fd: f64) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.fsync(fd as u64).await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn ftruncate(&self, fd: f64, size: f64) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner
                .fs
                .ftruncate(fd as u64, size as u64)
                .await
                .map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    pub fn fstat(&self, fd: f64) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move { Ok(stat_js(&inner.fs.fstat(fd as u64).await.map_err(fs_err)?)) })
    }

    /// Resolves, to whether the volume has a name index, once the index has loaded.
    pub fn index_ready(&self) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move { Ok(JsValue::from_bool(inner.fs.index_ready().await)) })
    }

    /// Entries anywhere in the volume whose name matches `pattern` (a glob with
    /// `*` or `?`, else a substring). Resolves to a JSON array of
    /// `{ path, ino, kind }`, at most `limit` long.
    pub fn search(&self, pattern: String, limit: u32) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.index_ready().await; // it loads in the background after an open
            let found = inner.fs.search(&pattern, limit as usize).map_err(fs_err)?;
            let list: Vec<serde_json::Value> = found
                .iter()
                .map(|f| json!({ "path": String::from_utf8_lossy(&f.path), "ino": f.ino, "kind": f.kind.as_str() }))
                .collect();
            Ok(JsValue::from_str(
                &serde_json::Value::Array(list).to_string(),
            ))
        })
    }

    /// Stores all buffered writes and waits until the object store has them.
    pub fn sync(&self) -> Promise {
        let inner = self.inner.clone();
        rt::promise(async move {
            inner.fs.sync().await.map_err(fs_err)?;
            Ok(JsValue::UNDEFINED)
        })
    }

    // ---------------------------------------------------------------- stats

    /// A JSON string: file system counters, the LSM tree's shape, the block
    /// cache, SlateDB's metrics and the object store's I/O counters.
    pub fn stats(&self) -> String {
        let inner = &self.inner;
        let statfs = inner.fs.statfs();
        let manifest = inner.db.manifest();
        let l0: Vec<u64> = manifest
            .l0()
            .iter()
            .map(|view| view.estimate_size())
            .collect();
        let runs: Vec<serde_json::Value> = manifest
            .compacted()
            .iter()
            .map(|run| json!({ "id": run.id, "ssts": run.sst_views().len(), "bytes": run.estimate_size() }))
            .collect();
        let (cache_bytes, cache_entries, cache_hits, cache_misses) = inner.cache.stats();
        let mut metrics = serde_json::Map::new();
        for metric in inner.metrics.snapshot().all() {
            let value = match &metric.value {
                MetricValue::Counter(v) => json!(v),
                MetricValue::Gauge(v) => json!(v),
                MetricValue::UpDownCounter(v) => json!(v),
                MetricValue::Histogram { sum, count, .. } => json!({ "sum": sum, "count": count }),
            };
            let labels: Vec<String> = metric
                .labels
                .iter()
                .map(|(k, v)| format!("{k}={v}"))
                .collect();
            let name = if labels.is_empty() {
                metric.name.clone()
            } else {
                format!("{}{{{}}}", metric.name, labels.join(","))
            };
            metrics.insert(name, value);
        }
        let store = inner.opfs.map(glue::opfs_stats).unwrap_or(JsValue::NULL);
        let store: serde_json::Value = js_sys::JSON::stringify(&store)
            .ok()
            .and_then(|s| s.as_string())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or(serde_json::Value::Null);
        json!({
            "fs": {
                "chunkSize": statfs.chunk_size,
                "inodes": statfs.inodes,
                "bytes": statfs.bytes,
                "openFiles": statfs.open_files,
                "openHandles": statfs.open_handles,
                "dirtyBytes": statfs.dirty_bytes,
                "pendingGc": statfs.pending_gc,
                "cachedInodes": statfs.cached_inodes,
                "cachedDentries": statfs.cached_dentries,
                "indexEntries": statfs.index_entries,
                "indexBytes": statfs.index_bytes,
                "indexLoadMs": statfs.index_load_ms,
                "indexFromSnapshot": statfs.index_from_snapshot,
                "indexReplayed": statfs.index_replayed,
                "indexOverLimit": statfs.index_over_limit,
            },
            "lsm": {
                "manifest": manifest.id(),
                "writerEpoch": manifest.writer_epoch(),
                "l0": l0,
                "sortedRuns": runs,
            },
            "cache": { "bytes": cache_bytes, "entries": cache_entries, "hits": cache_hits, "misses": cache_misses },
            "metrics": metrics,
            "store": store,
            "wasmMemory": wasm_memory_bytes(),
        })
        .to_string()
    }

    /// The objects under `prefix` in the object store: `[path, size, mtimeMs]` each.
    pub fn list_objects(&self, prefix: String) -> Promise {
        use futures::StreamExt;
        let inner = self.inner.clone();
        rt::promise(async move {
            let prefix = (!prefix.is_empty()).then(|| Path::from(prefix));
            let mut listing = inner.store.list(prefix.as_ref());
            let out = Array::new();
            while let Some(meta) = listing.next().await {
                let meta = meta.map_err(db_err)?;
                out.push(&Array::of3(
                    &JsValue::from_str(meta.location.as_ref()),
                    &JsValue::from_f64(meta.size as f64),
                    &JsValue::from_f64(meta.last_modified.timestamp_millis() as f64),
                ));
            }
            Ok(out.into())
        })
    }
}

fn wasm_memory_bytes() -> f64 {
    let buffer =
        js_sys::Reflect::get(&wasm_bindgen::memory(), &"buffer".into()).unwrap_or(JsValue::NULL);
    js_sys::Reflect::get(&buffer, &"byteLength".into())
        .ok()
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
}

/// Deletes an OPFS database directory. The database must not be open.
#[wasm_bindgen]
pub fn destroy(name: String) -> Promise {
    rt::promise(async move {
        rt::js_await(glue::opfs_destroy(&name)).await?;
        Ok(JsValue::UNDEFINED)
    })
}
