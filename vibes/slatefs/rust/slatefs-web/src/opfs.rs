//! An `object_store::ObjectStore` on the browser's Origin Private File System.
//!
//! Every object is one file. `js/glue.js` keeps a cache of open sync access
//! handles, so a range read of a warm SST is a single synchronous call that fills
//! a buffer in wasm memory. Puts go to a temporary file that is flushed and then
//! renamed, so an object is either absent or complete, also after a crash.

use crate::glue;
use crate::rt::{js_await, JsWait};
use async_trait::async_trait;
use bytes::Bytes;
use chrono::{DateTime, TimeZone, Utc};
use futures::stream::{self, BoxStream, StreamExt};
use js_sys::Promise;
use object_store::path::Path;
use object_store::{
    CopyMode, CopyOptions, Error, GetOptions, GetResult, GetResultPayload, ListResult,
    MultipartUpload, ObjectMeta, ObjectStore, PutMode, PutMultipartOptions, PutOptions, PutPayload,
    PutResult, Result, UploadPart,
};
use std::collections::BTreeSet;
use std::fmt;
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll};
use wasm_bindgen::{JsCast, JsValue};

const STORE: &str = "OPFS";

#[derive(Debug)]
struct JsError(String);

impl fmt::Display for JsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for JsError {}

fn js_message(value: &JsValue) -> String {
    if let Some(error) = value.dyn_ref::<js_sys::Error>() {
        return format!(
            "{}: {}",
            String::from(error.name()),
            String::from(error.message())
        );
    }
    value.as_string().unwrap_or_else(|| format!("{value:?}"))
}

fn to_error(value: JsValue, path: &str) -> Error {
    let code = js_sys::Reflect::get(&value, &JsValue::from_str("code"))
        .ok()
        .and_then(|c| c.as_string());
    let source = Box::new(JsError(js_message(&value)));
    match code.as_deref() {
        Some("NotFound") => Error::NotFound {
            path: path.to_string(),
            source,
        },
        Some("AlreadyExists") => Error::AlreadyExists {
            path: path.to_string(),
            source,
        },
        Some("Precondition") => Error::Precondition {
            path: path.to_string(),
            source,
        },
        _ => Error::Generic {
            store: STORE,
            source,
        },
    }
}

/// Awaits a glue promise and maps its value or error; `Send` and `'static`.
struct Call<T> {
    wait: JsWait,
    path: String,
    map: fn(JsValue) -> T,
}

impl<T> Future for Call<T> {
    type Output = Result<T>;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        match Pin::new(&mut self.wait).poll(cx) {
            Poll::Ready(Ok(value)) => Poll::Ready(Ok((self.map)(value))),
            Poll::Ready(Err(error)) => Poll::Ready(Err(to_error(error, &self.path))),
            Poll::Pending => Poll::Pending,
        }
    }
}

impl<T> Unpin for Call<T> {}

fn call<T>(promise: Promise, path: &str, map: fn(JsValue) -> T) -> Call<T> {
    Call {
        wait: js_await(promise),
        path: path.to_string(),
        map,
    }
}

fn as_f64(value: JsValue) -> f64 {
    value.as_f64().unwrap_or(0.0)
}

fn unit(_: JsValue) {}

fn listing(value: JsValue) -> Vec<(String, u64, f64)> {
    let array = js_sys::Array::from(&value);
    let mut out = Vec::with_capacity(array.length() as usize / 3);
    let mut i = 0;
    while i + 2 < array.length() {
        let path = array.get(i).as_string().unwrap_or_default();
        let size = array.get(i + 1).as_f64().unwrap_or(0.0) as u64;
        let mtime = array.get(i + 2).as_f64().unwrap_or(0.0);
        out.push((path, size, mtime));
        i += 3;
    }
    out
}

fn timestamp(mtime_ms: f64) -> DateTime<Utc> {
    Utc.timestamp_millis_opt(mtime_ms as i64)
        .single()
        .unwrap_or_default()
}

/// What a commit resolves to: the object's mtime and its ETag.
fn committed(value: JsValue) -> String {
    js_sys::Array::from(&value)
        .get(1)
        .as_string()
        .unwrap_or_default()
}

/// An object's metadata. The ETag comes from the glue, which adds this
/// session's generation of the object to its mtime and size.
fn meta(store: u32, location: &Path, size: u64, mtime_ms: f64) -> ObjectMeta {
    ObjectMeta {
        location: location.clone(),
        last_modified: timestamp(mtime_ms),
        size,
        e_tag: Some(glue::opfs_etag(
            store,
            location.as_ref(),
            mtime_ms,
            size as f64,
        )),
        version: None,
    }
}

/// One OPFS directory used as an object store.
pub struct OpfsStore {
    id: u32,
    name: String,
}

impl fmt::Debug for OpfsStore {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "OpfsStore({})", self.name)
    }
}

impl fmt::Display for OpfsStore {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "OPFS({})", self.name)
    }
}

impl Drop for OpfsStore {
    fn drop(&mut self) {
        glue::opfs_close(self.id);
    }
}

impl OpfsStore {
    /// Opens (creating it if needed) the OPFS directory `name`.
    pub fn open(name: &str) -> impl Future<Output = Result<OpfsStore>> + Send + 'static {
        glue::opfs_init(&wasm_bindgen::memory());
        let opened = call(glue::opfs_open(name), name, as_f64);
        let name = name.to_string();
        async move {
            let id = opened.await? as u32;
            let store = OpfsStore { id, name };
            // leftovers of puts cut short by a closed tab
            call(glue::opfs_sweep(id), "", unit).await?;
            Ok(store)
        }
    }

    pub fn id(&self) -> u32 {
        self.id
    }

    /// The slot of an open handle for `path`, opening the file if needed.
    async fn acquire(&self, path: &str) -> Result<u32> {
        let slot = glue::opfs_acquire(self.id, path);
        if slot != 0 {
            return Ok(slot);
        }
        Ok(call(glue::opfs_acquire_async(self.id, path), path, as_f64).await? as u32)
    }

    fn write_payload(id: u32, token: u32, payload: &PutPayload, mut at: u64) -> Result<u64> {
        for chunk in payload.iter() {
            if !chunk.is_empty() {
                glue::opfs_put_write(
                    id,
                    token,
                    chunk.as_ptr() as u32,
                    chunk.len() as u32,
                    at as f64,
                )
                .map_err(|e| to_error(e, ""))?;
            }
            at += chunk.len() as u64;
        }
        Ok(at)
    }
}

#[async_trait]
impl ObjectStore for OpfsStore {
    async fn put_opts(
        &self,
        location: &Path,
        payload: PutPayload,
        opts: PutOptions,
    ) -> Result<PutResult> {
        let path = location.as_ref();
        let (mode, expected) = match opts.mode {
            PutMode::Overwrite => (0, String::new()),
            PutMode::Create => (1, String::new()),
            PutMode::Update(version) => (2, version.e_tag.unwrap_or_default()),
        };
        let token = call(
            glue::opfs_put_begin(self.id, path, mode, &expected),
            path,
            as_f64,
        )
        .await? as u32;
        match Self::write_payload(self.id, token, &payload, 0) {
            Ok(_) => {}
            Err(error) => {
                let _ = call(glue::opfs_put_abort(self.id, token), path, unit).await;
                return Err(error);
            }
        };
        let e_tag = call(glue::opfs_put_commit(self.id, token), path, committed).await?;
        Ok(PutResult {
            e_tag: Some(e_tag),
            version: None,
            extensions: Default::default(),
        })
    }

    async fn put_multipart_opts(
        &self,
        location: &Path,
        _opts: PutMultipartOptions,
    ) -> Result<Box<dyn MultipartUpload>> {
        let path = location.as_ref();
        let token = call(glue::opfs_put_begin(self.id, path, 0, ""), path, as_f64).await? as u32;
        Ok(Box::new(OpfsUpload {
            id: self.id,
            token,
            offset: 0,
            path: path.to_string(),
            open: true,
        }))
    }

    async fn get_opts(&self, location: &Path, options: GetOptions) -> Result<GetResult> {
        let path = location.as_ref();
        loop {
            let slot = self.acquire(path).await?;
            // From here to the read nothing awaits, so the slot stays valid.
            let size = glue::opfs_size(self.id, slot);
            if size < 0.0 {
                continue; // evicted between the open and now; open again
            }
            let size = size as u64;
            let meta = meta(self.id, location, size, glue::opfs_mtime(self.id, slot));
            options.check_preconditions(&meta)?;
            let range = match &options.range {
                Some(range) => range.as_range(size).map_err(|source| Error::Generic {
                    store: STORE,
                    source: Box::new(source),
                })?,
                None => 0..size,
            };
            let data = if options.head {
                Bytes::new()
            } else {
                let len = (range.end - range.start) as usize;
                let mut buf: Vec<u8> = Vec::with_capacity(len);
                let read = glue::opfs_read(
                    self.id,
                    slot,
                    buf.as_mut_ptr() as u32,
                    len as u32,
                    range.start as f64,
                );
                if read < 0 {
                    continue;
                }
                if read as usize != len {
                    return Err(Error::Generic {
                        store: STORE,
                        source: Box::new(JsError(format!(
                            "short read of {path}: {read} of {len} bytes"
                        ))),
                    });
                }
                // SAFETY: the read filled exactly `len` bytes.
                unsafe { buf.set_len(len) };
                Bytes::from(buf)
            };
            let stream = stream::once(futures::future::ready(Ok(data)));
            return Ok(GetResult {
                payload: GetResultPayload::Stream(stream.boxed()),
                meta,
                range,
                attributes: Default::default(),
                extensions: Default::default(),
            });
        }
    }

    fn delete_stream(
        &self,
        locations: BoxStream<'static, Result<Path>>,
    ) -> BoxStream<'static, Result<Path>> {
        let id = self.id;
        locations
            .then(move |location| async move {
                let location = location?;
                call(
                    glue::opfs_delete(id, location.as_ref()),
                    location.as_ref(),
                    unit,
                )
                .await?;
                Ok(location)
            })
            .boxed()
    }

    fn list(&self, prefix: Option<&Path>) -> BoxStream<'static, Result<ObjectMeta>> {
        let prefix = prefix.map(|p| p.as_ref().to_string()).unwrap_or_default();
        let listed = call(glue::opfs_list(self.id, &prefix), &prefix, listing);
        let id = self.id;
        stream::once(listed)
            .flat_map(move |result| match result {
                Ok(entries) => {
                    let mut entries: Vec<Result<ObjectMeta>> = entries
                        .into_iter()
                        .map(|(path, size, mtime)| Ok(meta(id, &Path::from(path), size, mtime)))
                        .collect();
                    entries.sort_by(|a, b| match (a, b) {
                        (Ok(a), Ok(b)) => a.location.cmp(&b.location),
                        _ => std::cmp::Ordering::Equal,
                    });
                    stream::iter(entries)
                }
                Err(error) => stream::iter(vec![Err(error)]),
            })
            .boxed()
    }

    async fn list_with_delimiter(&self, prefix: Option<&Path>) -> Result<ListResult> {
        let root = prefix.cloned().unwrap_or_default();
        let prefix = root.as_ref().to_string();
        let entries = call(glue::opfs_list(self.id, &prefix), &prefix, listing).await?;
        let depth = root.parts().count();
        let mut common_prefixes = BTreeSet::new();
        let mut objects = Vec::new();
        for (path, size, mtime) in entries {
            let location = Path::from(path);
            let mut parts = location.parts().skip(depth);
            let Some(first) = parts.next() else { continue };
            if parts.next().is_some() {
                common_prefixes.insert(root.clone().join(first));
            } else {
                objects.push(meta(self.id, &location, size, mtime));
            }
        }
        Ok(ListResult {
            common_prefixes: common_prefixes.into_iter().collect(),
            objects,
            extensions: Default::default(),
        })
    }

    async fn copy_opts(&self, from: &Path, to: &Path, options: CopyOptions) -> Result<()> {
        let data = self
            .get_opts(from, GetOptions::default())
            .await?
            .bytes()
            .await?;
        let mode = match options.mode {
            CopyMode::Overwrite => PutMode::Overwrite,
            CopyMode::Create => PutMode::Create,
        };
        self.put_opts(to, data.into(), PutOptions::from(mode))
            .await?;
        Ok(())
    }
}

/// A multipart upload: parts are written in order to the temporary file.
#[derive(Debug)]
struct OpfsUpload {
    id: u32,
    token: u32,
    offset: u64,
    path: String,
    open: bool,
}

#[async_trait]
impl MultipartUpload for OpfsUpload {
    fn put_part(&mut self, data: PutPayload) -> UploadPart {
        let at = self.offset;
        self.offset += data.content_length() as u64;
        let (id, token) = (self.id, self.token);
        Box::pin(async move { OpfsStore::write_payload(id, token, &data, at).map(|_| ()) })
    }

    async fn complete(&mut self) -> Result<PutResult> {
        self.open = false;
        let e_tag = call(
            glue::opfs_put_commit(self.id, self.token),
            &self.path,
            committed,
        )
        .await?;
        Ok(PutResult {
            e_tag: Some(e_tag),
            version: None,
            extensions: Default::default(),
        })
    }

    async fn abort(&mut self) -> Result<()> {
        self.open = false;
        call(glue::opfs_put_abort(self.id, self.token), &self.path, unit).await
    }
}

impl Drop for OpfsUpload {
    fn drop(&mut self) {
        if self.open {
            let _ = glue::opfs_put_abort(self.id, self.token);
        }
    }
}

/// Blobs as OPFS files under `blobs/`, next to the database's objects.
///
/// Reads and writes are synchronous calls on a cached access handle; only the
/// first use of a blob (or the first after its handle was evicted) awaits.
pub struct OpfsBlobs {
    store: std::sync::Arc<OpfsStore>,
}

const BLOB_DIR: &str = "blobs";

fn blob_path(id: u64) -> String {
    format!("{BLOB_DIR}/{id:016x}")
}

fn io(error: Error) -> slatefs::FsError {
    slatefs::FsError::Io(error.to_string())
}

fn gone(what: &str, id: u64) -> slatefs::FsError {
    slatefs::FsError::Io(format!("{what} blob {id}: its file handle was closed"))
}

fn blob_listing(value: JsValue) -> Vec<(u64, u64)> {
    let array = js_sys::Array::from(&value);
    let mut out = Vec::with_capacity(array.length() as usize / 2);
    let mut i = 0;
    while i + 1 < array.length() {
        let name = array.get(i).as_string().unwrap_or_default();
        if let Ok(id) = u64::from_str_radix(&name, 16) {
            out.push((id, array.get(i + 1).as_f64().unwrap_or(0.0) as u64));
        }
        i += 2;
    }
    out
}

impl OpfsBlobs {
    pub fn new(store: std::sync::Arc<OpfsStore>) -> Self {
        OpfsBlobs { store }
    }

    /// The slot of the blob's open handle. It stays valid until the next await.
    async fn slot(&self, id: u64, create: bool) -> slatefs::Result<u32> {
        let path = blob_path(id);
        let slot = glue::opfs_acquire(self.store.id, &path);
        if slot != 0 {
            return Ok(slot);
        }
        let open = if create {
            glue::opfs_acquire_create(self.store.id, &path)
        } else {
            glue::opfs_acquire_async(self.store.id, &path)
        };
        Ok(call(open, &path, as_f64).await.map_err(io)? as u32)
    }

    fn check(
        result: std::result::Result<i32, JsValue>,
        what: &str,
        id: u64,
    ) -> slatefs::Result<()> {
        match result {
            Ok(n) if n >= 0 => Ok(()),
            Ok(_) => Err(gone(what, id)),
            Err(error) => Err(io(to_error(error, &blob_path(id)))),
        }
    }
}

#[async_trait]
impl slatefs::BlobStore for OpfsBlobs {
    async fn create(&self, id: u64) -> slatefs::Result<()> {
        let slot = self.slot(id, true).await?;
        Self::check(glue::opfs_truncate(self.store.id, slot, 0.0), "create", id)
    }

    async fn read(&self, id: u64, offset: u64, len: usize) -> slatefs::Result<Vec<u8>> {
        let slot = self.slot(id, false).await?;
        let size = glue::opfs_size(self.store.id, slot);
        if size < 0.0 {
            return Err(gone("read", id));
        }
        let len = (size as u64).saturating_sub(offset).min(len as u64) as usize;
        let mut buf: Vec<u8> = Vec::with_capacity(len);
        if len > 0 {
            let read = glue::opfs_read(
                self.store.id,
                slot,
                buf.as_mut_ptr() as u32,
                len as u32,
                offset as f64,
            );
            if read < 0 {
                return Err(gone("read", id));
            }
            // SAFETY: the read filled `read` bytes, at most `len`.
            unsafe { buf.set_len((read as usize).min(len)) };
        }
        Ok(buf)
    }

    async fn write(&self, id: u64, offset: u64, data: Bytes) -> slatefs::Result<()> {
        let slot = self.slot(id, false).await?;
        if data.is_empty() {
            return Ok(());
        }
        let written = glue::opfs_write(
            self.store.id,
            slot,
            data.as_ptr() as u32,
            data.len() as u32,
            offset as f64,
        );
        Self::check(written, "write", id)
    }

    async fn truncate(&self, id: u64, size: u64) -> slatefs::Result<()> {
        let slot = self.slot(id, false).await?;
        Self::check(
            glue::opfs_truncate(self.store.id, slot, size as f64),
            "truncate",
            id,
        )
    }

    async fn sync(&self, id: u64) -> slatefs::Result<()> {
        // A handle that was evicted flushed on its way out: nothing to open.
        let slot = glue::opfs_acquire(self.store.id, &blob_path(id));
        if slot == 0 {
            return Ok(());
        }
        Self::check(glue::opfs_flush(self.store.id, slot), "sync", id)
    }

    async fn delete(&self, id: u64) -> slatefs::Result<()> {
        let path = blob_path(id);
        call(glue::opfs_delete(self.store.id, &path), &path, unit)
            .await
            .map_err(io)
    }

    async fn list(&self) -> slatefs::Result<Vec<(u64, u64)>> {
        call(
            glue::opfs_blob_list(self.store.id, BLOB_DIR),
            BLOB_DIR,
            blob_listing,
        )
        .await
        .map_err(io)
    }
}
