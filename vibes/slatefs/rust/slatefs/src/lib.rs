//! SlateFS: a POSIX-like file system stored in [SlateDB](https://slatedb.io), an
//! LSM tree that keeps its data in an object store.
//!
//! The crate is plain async Rust over `slatedb::Db`: it builds for native targets
//! and for `wasm32-unknown-unknown`. [`Fs`] has an inode-level interface (lookup,
//! create, read, write, rename, ... in the shape a VFS or FUSE layer wants) and a
//! path-level one on top of it.

pub mod blob;
pub mod cache;
pub mod chunk;
mod error;
mod fs;
pub mod index;
mod inode;
pub mod keys;

pub use blob::{BlobStore, MemBlobs};
pub use chunk::ChunkMerge;
pub use error::{FsError, Result};
pub use fs::{
    Fs, Options, SetAttr, StatFs, MAX_FILE_SIZE, MAX_NAME, O_ACCMODE, O_APPEND, O_CREAT, O_EXCL,
    O_RDONLY, O_RDWR, O_TRUNC, O_WRONLY, ROOT,
};
pub use index::Found;
pub use inode::{DirEntry, FileType, Inode, Stat};

/// An inode number. Never reused.
pub type Ino = u64;
