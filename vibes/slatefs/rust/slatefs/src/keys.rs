//! Key layout. Big-endian integers keep keys in numeric order, so one file's
//! chunks and one directory's entries are each a contiguous key range.
//!
//! | key                         | value                         |
//! |-----------------------------|-------------------------------|
//! | `s`                         | superblock                    |
//! | `i` ino                     | inode (and small-file data)   |
//! | `d` parent-ino name         | child ino, file type          |
//! | `c` ino chunk-index         | file data, at most one chunk  |
//! | `g` ino first-chunk         | chunk range waiting to be deleted |
//! | `o` ino                     | inode unlinked while open     |
//! | `n`, `n` piece-index        | snapshot of the name index: its header, its pieces |

use crate::Ino;

pub const SUPER: &[u8] = b"s";

/// The header of the name index snapshot.
pub const INDEX_HEAD: &[u8] = b"n";

/// Piece `index` of the name index snapshot.
pub fn index_piece(index: u32) -> [u8; 5] {
    let mut k = [0u8; 5];
    k[0] = b'n';
    k[1..].copy_from_slice(&index.to_be_bytes());
    k
}

pub fn inode(ino: Ino) -> [u8; 9] {
    let mut k = [0u8; 9];
    k[0] = b'i';
    k[1..].copy_from_slice(&ino.to_be_bytes());
    k
}

pub fn dirent_prefix(parent: Ino) -> [u8; 9] {
    let mut k = [0u8; 9];
    k[0] = b'd';
    k[1..].copy_from_slice(&parent.to_be_bytes());
    k
}

pub fn dirent(parent: Ino, name: &[u8]) -> Vec<u8> {
    let mut k = Vec::with_capacity(9 + name.len());
    k.extend_from_slice(&dirent_prefix(parent));
    k.extend_from_slice(name);
    k
}

pub fn chunk(ino: Ino, index: u64) -> [u8; 17] {
    let mut k = [0u8; 17];
    k[0] = b'c';
    k[1..9].copy_from_slice(&ino.to_be_bytes());
    k[9..].copy_from_slice(&index.to_be_bytes());
    k
}

/// The chunk index in a chunk key.
pub fn chunk_index(key: &[u8]) -> Option<u64> {
    (key.len() == 17 && key[0] == b'c').then(|| u64::from_be_bytes(key[9..17].try_into().unwrap()))
}

pub fn gc(ino: Ino, first: u64) -> [u8; 17] {
    let mut k = chunk(ino, first);
    k[0] = b'g';
    k
}

pub fn orphan(ino: Ino) -> [u8; 9] {
    let mut k = inode(ino);
    k[0] = b'o';
    k
}

/// The ino in an `i`, `o`, `g` or `c` key.
pub fn key_ino(key: &[u8]) -> Option<Ino> {
    (key.len() >= 9).then(|| u64::from_be_bytes(key[1..9].try_into().unwrap()))
}
