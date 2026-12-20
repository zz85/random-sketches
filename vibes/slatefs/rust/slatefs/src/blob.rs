//! Where large files keep their data.
//!
//! SlateDB is good at many small values: it packs them into a few objects. A
//! large file gains nothing from that and pays for it, since every byte passes
//! through the WAL, an SST and compaction. So a file at or above
//! [`Options::blob_min`](crate::Options) is stored as one *blob* outside the
//! database, named by its inode number, and SlateDB keeps only its inode.
//!
//! A blob is mutable: reads and writes at any offset go straight to it. That
//! needs a store that can overwrite in place (a local file, an OPFS file). It
//! does not fit an object store such as S3.
//!
//! What a crash can leave behind, and who repairs it (at the next mount):
//!
//! - a blob with no inode, or whose inode does not say blob (a create, a
//!   promotion or a delete cut short): deleted;
//! - a blob longer than its inode's size (appended data whose size was not
//!   stored yet, or a truncate cut short): cut to the inode's size.
//!
//! The file system always makes a blob durable (`sync`) before it stores a size
//! that covers the new data, so an inode never claims bytes that were lost.

use crate::error::{FsError, Result};
use async_trait::async_trait;
use bytes::Bytes;
use std::collections::HashMap;
use std::sync::Mutex;

#[async_trait]
pub trait BlobStore: Send + Sync {
    /// Creates blob `id`, empty. An existing blob of that id is emptied.
    async fn create(&self, id: u64) -> Result<()>;
    /// Up to `len` bytes at `offset`; fewer only at the end of the blob.
    async fn read(&self, id: u64, offset: u64, len: usize) -> Result<Vec<u8>>;
    /// Writes at `offset`. A gap between the blob's end and `offset` reads as zeros.
    async fn write(&self, id: u64, offset: u64, data: Bytes) -> Result<()>;
    /// Sets the blob's length; a longer blob is extended with zeros.
    async fn truncate(&self, id: u64, size: u64) -> Result<()>;
    /// Makes everything written so far durable.
    async fn sync(&self, id: u64) -> Result<()>;
    /// Deletes blob `id`. Deleting one that does not exist is not an error.
    async fn delete(&self, id: u64) -> Result<()>;
    /// Every blob with its length.
    async fn list(&self) -> Result<Vec<(u64, u64)>>;
}

/// Blobs in memory, for tests.
#[derive(Default)]
pub struct MemBlobs {
    blobs: Mutex<HashMap<u64, Vec<u8>>>,
}

impl MemBlobs {
    pub fn new() -> Self {
        Self::default()
    }

    /// The length of blob `id`, if it exists.
    pub fn len_of(&self, id: u64) -> Option<u64> {
        self.blobs.lock().unwrap().get(&id).map(|b| b.len() as u64)
    }

    pub fn count(&self) -> usize {
        self.blobs.lock().unwrap().len()
    }

    fn with<T>(&self, id: u64, f: impl FnOnce(&mut Vec<u8>) -> T) -> Result<T> {
        let mut blobs = self.blobs.lock().unwrap();
        blobs
            .get_mut(&id)
            .map(f)
            .ok_or_else(|| FsError::Io(format!("blob {id} does not exist")))
    }
}

#[async_trait]
impl BlobStore for MemBlobs {
    async fn create(&self, id: u64) -> Result<()> {
        self.blobs.lock().unwrap().insert(id, Vec::new());
        Ok(())
    }

    async fn read(&self, id: u64, offset: u64, len: usize) -> Result<Vec<u8>> {
        self.with(id, |blob| {
            let start = (offset as usize).min(blob.len());
            let end = start.saturating_add(len).min(blob.len());
            blob[start..end].to_vec()
        })
    }

    async fn write(&self, id: u64, offset: u64, data: Bytes) -> Result<()> {
        self.with(id, |blob| {
            crate::chunk::write_at(blob, offset as usize, &data)
        })
    }

    async fn truncate(&self, id: u64, size: u64) -> Result<()> {
        self.with(id, |blob| blob.resize(size as usize, 0))
    }

    async fn sync(&self, id: u64) -> Result<()> {
        self.with(id, |_| ())
    }

    async fn delete(&self, id: u64) -> Result<()> {
        self.blobs.lock().unwrap().remove(&id);
        Ok(())
    }

    async fn list(&self) -> Result<Vec<(u64, u64)>> {
        Ok(self
            .blobs
            .lock()
            .unwrap()
            .iter()
            .map(|(id, b)| (*id, b.len() as u64))
            .collect())
    }
}
