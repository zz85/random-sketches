//! A small LRU block cache for SlateDB.
//!
//! SlateDB's own caches (foyer, moka) need threads and `std::time::Instant`,
//! neither of which a browser's wasm32 target has. This one needs neither.

use async_trait::async_trait;
use lru::LruCache;
use slatedb::db_cache::{CachedEntry, CachedKey, DbCache};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

struct Inner {
    entries: LruCache<CachedKey, CachedEntry>,
    bytes: u64,
}

pub struct LruDbCache {
    inner: Mutex<Inner>,
    capacity: u64,
    hits: AtomicU64,
    misses: AtomicU64,
}

impl LruDbCache {
    /// A cache that holds at most `capacity` bytes of blocks, indexes and filters.
    pub fn new(capacity: u64) -> Self {
        LruDbCache {
            inner: Mutex::new(Inner {
                entries: LruCache::unbounded(),
                bytes: 0,
            }),
            capacity,
            hits: AtomicU64::new(0),
            misses: AtomicU64::new(0),
        }
    }

    fn get(&self, key: &CachedKey) -> Option<CachedEntry> {
        let hit = self.inner.lock().unwrap().entries.get(key).cloned();
        let counter = if hit.is_some() {
            &self.hits
        } else {
            &self.misses
        };
        counter.fetch_add(1, Ordering::Relaxed);
        hit
    }

    /// (bytes held, entries, hits, misses)
    pub fn stats(&self) -> (u64, u64, u64, u64) {
        let inner = self.inner.lock().unwrap();
        (
            inner.bytes,
            inner.entries.len() as u64,
            self.hits.load(Ordering::Relaxed),
            self.misses.load(Ordering::Relaxed),
        )
    }
}

#[async_trait]
impl DbCache for LruDbCache {
    async fn get_block(&self, key: &CachedKey) -> Result<Option<CachedEntry>, slatedb::Error> {
        Ok(self.get(key))
    }

    async fn get_index(&self, key: &CachedKey) -> Result<Option<CachedEntry>, slatedb::Error> {
        Ok(self.get(key))
    }

    async fn get_filter(&self, key: &CachedKey) -> Result<Option<CachedEntry>, slatedb::Error> {
        Ok(self.get(key))
    }

    async fn get_stats(&self, key: &CachedKey) -> Result<Option<CachedEntry>, slatedb::Error> {
        Ok(self.get(key))
    }

    async fn insert(&self, key: CachedKey, value: CachedEntry) {
        let size = value.size() as u64;
        if size > self.capacity {
            return;
        }
        let mut inner = self.inner.lock().unwrap();
        inner.bytes += size;
        if let Some(old) = inner.entries.put(key, value) {
            inner.bytes -= old.size() as u64;
        }
        while inner.bytes > self.capacity {
            match inner.entries.pop_lru() {
                Some((_, evicted)) => inner.bytes -= evicted.size() as u64,
                None => break,
            }
        }
    }

    async fn remove(&self, key: &CachedKey) {
        let mut inner = self.inner.lock().unwrap();
        if let Some(old) = inner.entries.pop(key) {
            inner.bytes -= old.size() as u64;
        }
    }

    fn entry_count(&self) -> u64 {
        self.inner.lock().unwrap().entries.len() as u64
    }
}
