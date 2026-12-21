//! The whole namespace in memory: every directory entry of the volume in a
//! flat arena.
//!
//! SlateDB stays the source of truth (the `d` keys). This index is a copy of
//! them, loaded with one scan at mount and changed with every create, unlink
//! and rename. With it a name lookup, a directory listing and an emptiness
//! check read no key, a lookup of a name that does not exist is answered at
//! once, and names can be searched across the volume.
//!
//! Layout, for locality and a small footprint:
//!
//! - a node is one directory entry, 32 bytes, in one `Vec`. Nodes refer to each
//!   other by `u32` position, not by pointer: `parent`, `first_child`, and the
//!   `next` / `prev` entry of the same directory (so removing one is O(1));
//! - all names lie back to back in one byte buffer; a node has an offset and a
//!   length. The bytes of removed and renamed entries are reclaimed when they
//!   make up half the buffer;
//! - a hash table of node positions answers `(directory, name)`. It stores no
//!   keys: a candidate is checked against the node and the name buffer.
//!
//! A node is an entry, not an inode: a file with two hard links has two nodes.
//! A directory has exactly one, so directories are also found by inode number.

use crate::inode::{DirEntry, FileType};
use crate::Ino;
use bytes::Bytes;
use hashbrown::HashTable;
use std::collections::HashMap;

const NONE: u32 = u32::MAX;
const ROOT_NODE: u32 = 0;
const FREE: u8 = 0;

#[derive(Clone, Copy)]
struct Node {
    ino: Ino,
    parent: u32,
    first_child: u32,
    next: u32,
    prev: u32,
    name_off: u32,
    name_len: u16,
    /// A `FileType`, or `FREE` for an unused slot.
    kind: u8,
}

/// One result of [`NameIndex::search`].
#[derive(Debug, Clone, PartialEq)]
pub struct Found {
    /// The entry's path from the root, starting with `/`.
    pub path: Vec<u8>,
    pub ino: Ino,
    pub kind: FileType,
}

pub struct NameIndex {
    nodes: Vec<Node>,
    names: Vec<u8>,
    /// Bytes of `names` that no node refers to any more.
    dead_names: usize,
    free: Vec<u32>,
    table: HashTable<u32>,
    /// Directory inode number to its node.
    dirs: HashMap<Ino, u32>,
    entries: usize,
}

fn hash(parent: u32, name: &[u8]) -> u64 {
    // FxHash over the parent and the name, eight bytes at a time.
    const K: u64 = 0x517c_c1b7_2722_0a95;
    let mut h = (parent as u64).wrapping_mul(K);
    let mut chunks = name.chunks_exact(8);
    for chunk in &mut chunks {
        let word = u64::from_le_bytes(chunk.try_into().unwrap());
        h = (h.rotate_left(5) ^ word).wrapping_mul(K);
    }
    let mut tail = [0u8; 8];
    let rest = chunks.remainder();
    tail[..rest.len()].copy_from_slice(rest);
    h = (h.rotate_left(5) ^ u64::from_le_bytes(tail)).wrapping_mul(K);
    (h.rotate_left(5) ^ name.len() as u64).wrapping_mul(K)
}

fn kind_of(kind: u8) -> FileType {
    match kind {
        2 => FileType::Dir,
        3 => FileType::Symlink,
        _ => FileType::File,
    }
}

impl NameIndex {
    /// An index that holds the root directory `root` and nothing else.
    pub fn new(root: Ino) -> NameIndex {
        let mut index = NameIndex {
            nodes: Vec::new(),
            names: Vec::new(),
            dead_names: 0,
            free: Vec::new(),
            table: HashTable::new(),
            dirs: HashMap::new(),
            entries: 0,
        };
        index.nodes.push(Node {
            ino: root,
            parent: NONE,
            first_child: NONE,
            next: NONE,
            prev: NONE,
            name_off: 0,
            name_len: 0,
            kind: FileType::Dir as u8,
        });
        index.dirs.insert(root, ROOT_NODE);
        index
    }

    /// An empty index with room for `entries` entries.
    pub fn with_capacity(root: Ino, entries: usize) -> NameIndex {
        let mut index = NameIndex::new(root);
        index.nodes.reserve(entries);
        index.names.reserve(entries * 12);
        index.table.reserve(entries, |_| 0);
        index
    }

    /// Every entry as bytes, for [`decode_entries`]: a count, then for each
    /// entry its directory, its inode number, its kind and its name.
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(4 + self.entries * 19 + self.names.len());
        out.extend_from_slice(&(self.entries as u32).to_le_bytes());
        for node in self.nodes.iter().skip(1) {
            if node.kind == FREE || node.parent == NONE {
                continue;
            }
            out.extend_from_slice(&self.nodes[node.parent as usize].ino.to_le_bytes());
            out.extend_from_slice(&node.ino.to_le_bytes());
            out.push(node.kind);
            out.extend_from_slice(&node.name_len.to_le_bytes());
            out.extend_from_slice(self.name(node));
        }
        out
    }

    /// Entries held (the root is not one).
    pub fn len(&self) -> usize {
        self.entries
    }

    pub fn is_empty(&self) -> bool {
        self.entries == 0
    }

    /// About how many bytes of memory the index occupies.
    pub fn memory_bytes(&self) -> usize {
        self.nodes.capacity() * std::mem::size_of::<Node>()
            + self.names.capacity()
            + self.free.capacity() * 4
            + self.table.capacity() * 5
            + self.dirs.capacity() * 20
    }

    fn name(&self, node: &Node) -> &[u8] {
        &self.names[node.name_off as usize..node.name_off as usize + node.name_len as usize]
    }

    fn find(&self, parent: u32, name: &[u8]) -> Option<u32> {
        self.table
            .find(hash(parent, name), |&id| {
                let node = &self.nodes[id as usize];
                node.parent == parent && self.name(node) == name
            })
            .copied()
    }

    /// The entry `name` of directory `dir`.
    pub fn lookup(&self, dir: Ino, name: &[u8]) -> Option<(Ino, FileType)> {
        let parent = *self.dirs.get(&dir)?;
        let node = &self.nodes[self.find(parent, name)? as usize];
        Some((node.ino, kind_of(node.kind)))
    }

    fn alloc(&mut self, node: Node) -> u32 {
        match self.free.pop() {
            Some(id) => {
                self.nodes[id as usize] = node;
                id
            }
            None => {
                self.nodes.push(node);
                (self.nodes.len() - 1) as u32
            }
        }
    }

    fn store_name(&mut self, name: &[u8]) -> (u32, u16) {
        let off = self.names.len() as u32;
        self.names.extend_from_slice(name);
        (off, name.len() as u16)
    }

    /// The node of directory `dir`. One that is not known yet (its own entry
    /// comes later in the scan that loads the index) gets a detached node.
    fn dir_node(&mut self, dir: Ino) -> u32 {
        if let Some(&id) = self.dirs.get(&dir) {
            return id;
        }
        let id = self.alloc(Node {
            ino: dir,
            parent: NONE,
            first_child: NONE,
            next: NONE,
            prev: NONE,
            name_off: 0,
            name_len: 0,
            kind: FileType::Dir as u8,
        });
        self.dirs.insert(dir, id);
        id
    }

    /// Hangs `id` into directory node `parent` under its name.
    fn attach(&mut self, id: u32, parent: u32) {
        let head = self.nodes[parent as usize].first_child;
        {
            let node = &mut self.nodes[id as usize];
            node.parent = parent;
            node.prev = NONE;
            node.next = head;
        }
        if head != NONE {
            self.nodes[head as usize].prev = id;
        }
        self.nodes[parent as usize].first_child = id;
        let node = &self.nodes[id as usize];
        let h = hash(parent, self.name(node));
        let (nodes, names) = (&self.nodes, &self.names);
        self.table.insert_unique(h, id, |&other| {
            let n = &nodes[other as usize];
            hash(
                n.parent,
                &names[n.name_off as usize..n.name_off as usize + n.name_len as usize],
            )
        });
        self.entries += 1;
    }

    /// Takes `id` out of its directory and out of the table. Its name bytes
    /// become garbage; the node itself stays allocated.
    fn detach(&mut self, id: u32) {
        let node = self.nodes[id as usize];
        let h = hash(node.parent, self.name(&node));
        if let Ok(entry) = self.table.find_entry(h, |&other| other == id) {
            entry.remove();
        }
        if node.prev != NONE {
            self.nodes[node.prev as usize].next = node.next;
        } else {
            self.nodes[node.parent as usize].first_child = node.next;
        }
        if node.next != NONE {
            self.nodes[node.next as usize].prev = node.prev;
        }
        self.dead_names += node.name_len as usize;
        let node = &mut self.nodes[id as usize];
        node.parent = NONE;
        node.next = NONE;
        node.prev = NONE;
        node.name_len = 0;
        self.entries -= 1;
    }

    /// Adds the entry `name` -> `ino` to directory `dir`, in place of any entry
    /// of that name.
    pub fn insert(&mut self, dir: Ino, name: &[u8], ino: Ino, kind: FileType) {
        let parent = self.dir_node(dir);
        if let Some(old) = self.find(parent, name) {
            self.release(old);
        }
        let (name_off, name_len) = self.store_name(name);
        let id = if kind == FileType::Dir {
            // It may exist already, detached, if its children were seen first.
            let id = self.dir_node(ino);
            let node = &mut self.nodes[id as usize];
            node.name_off = name_off;
            node.name_len = name_len;
            id
        } else {
            self.alloc(Node {
                ino,
                parent: NONE,
                first_child: NONE,
                next: NONE,
                prev: NONE,
                name_off,
                name_len,
                kind: kind as u8,
            })
        };
        self.attach(id, parent);
    }

    /// Detaches `id` and frees its slot.
    fn release(&mut self, id: u32) {
        self.detach(id);
        let node = &mut self.nodes[id as usize];
        if node.kind == FileType::Dir as u8 {
            self.dirs.remove(&node.ino);
        }
        node.kind = FREE;
        self.free.push(id);
        self.maybe_compact();
    }

    /// Removes the entry `name` of directory `dir`. False if there is none.
    pub fn remove(&mut self, dir: Ino, name: &[u8]) -> bool {
        let found = self
            .dirs
            .get(&dir)
            .and_then(|&parent| self.find(parent, name));
        match found {
            Some(id) => {
                self.release(id);
                true
            }
            None => false,
        }
    }

    /// Moves the entry `name` of `dir` to `new_name` in `new_dir`, in place of
    /// any entry there. A directory keeps its node, so its entries stay put.
    pub fn rename(&mut self, dir: Ino, name: &[u8], new_dir: Ino, new_name: &[u8]) -> bool {
        let Some(id) = self
            .dirs
            .get(&dir)
            .and_then(|&parent| self.find(parent, name))
        else {
            return false;
        };
        let new_parent = self.dir_node(new_dir);
        if let Some(old) = self.find(new_parent, new_name) {
            if old == id {
                return true;
            }
            self.release(old);
        }
        self.detach(id);
        let (name_off, name_len) = self.store_name(new_name);
        let node = &mut self.nodes[id as usize];
        node.name_off = name_off;
        node.name_len = name_len;
        self.attach(id, new_parent);
        self.maybe_compact();
        true
    }

    /// True if directory `dir` has no entry; `None` if it is not a known directory.
    pub fn dir_is_empty(&self, dir: Ino) -> Option<bool> {
        let id = *self.dirs.get(&dir)?;
        Some(self.nodes[id as usize].first_child == NONE)
    }

    /// The entries of directory `dir`, in byte order of their names.
    pub fn children(&self, dir: Ino) -> Option<Vec<DirEntry>> {
        let parent = *self.dirs.get(&dir)?;
        let mut ids = Vec::new();
        let mut id = self.nodes[parent as usize].first_child;
        while id != NONE {
            ids.push(id);
            id = self.nodes[id as usize].next;
        }
        ids.sort_unstable_by(|&a, &b| {
            self.name(&self.nodes[a as usize])
                .cmp(self.name(&self.nodes[b as usize]))
        });
        Some(
            ids.into_iter()
                .map(|id| {
                    let node = &self.nodes[id as usize];
                    DirEntry {
                        name: self.name(node).to_vec(),
                        ino: node.ino,
                        kind: kind_of(node.kind),
                    }
                })
                .collect(),
        )
    }

    /// The path of node `id`, or `None` if it does not hang under the root.
    fn path_of(&self, id: u32) -> Option<Vec<u8>> {
        let mut parts = Vec::new();
        let mut at = id;
        while at != ROOT_NODE {
            let node = &self.nodes[at as usize];
            if node.parent == NONE {
                return None;
            }
            parts.push(self.name(node));
            at = node.parent;
        }
        let mut path = Vec::with_capacity(parts.iter().map(|p| p.len() + 1).sum());
        for part in parts.iter().rev() {
            path.push(b'/');
            path.extend_from_slice(part);
        }
        Some(path)
    }

    /// Entries whose name matches `pattern`, at most `limit` of them, in no
    /// particular order. A pattern with `*` or `?` is a glob over the whole
    /// name; any other is a substring. Letters match in either case (ASCII).
    ///
    /// This reads every name: about a millisecond per hundred thousand entries.
    pub fn search(&self, pattern: &[u8], limit: usize) -> Vec<Found> {
        let pattern = pattern.to_ascii_lowercase();
        let glob = pattern.iter().any(|&b| b == b'*' || b == b'?');
        let mut out = Vec::new();
        for (id, node) in self.nodes.iter().enumerate().skip(1) {
            if out.len() >= limit {
                break;
            }
            if node.kind == FREE || node.parent == NONE {
                continue;
            }
            let name = self.name(node);
            let hit = if glob {
                glob_match(&pattern, name)
            } else {
                contains(name, &pattern)
            };
            if !hit {
                continue;
            }
            if let Some(path) = self.path_of(id as u32) {
                out.push(Found {
                    path,
                    ino: node.ino,
                    kind: kind_of(node.kind),
                });
            }
        }
        out
    }

    /// Rewrites the name buffer without the bytes nothing refers to.
    fn maybe_compact(&mut self) {
        if self.dead_names < 64 * 1024 || self.dead_names * 2 < self.names.len() {
            return;
        }
        let mut names = Vec::with_capacity(self.names.len() - self.dead_names);
        for node in self.nodes.iter_mut() {
            if node.kind == FREE || node.name_len == 0 {
                node.name_off = 0;
                continue;
            }
            let off = names.len() as u32;
            names.extend_from_slice(
                &self.names
                    [node.name_off as usize..node.name_off as usize + node.name_len as usize],
            );
            node.name_off = off;
        }
        self.names = names;
        self.dead_names = 0;
    }
}

/// One directory entry outside an index: directory, name, inode number, kind.
pub type Entry = (Ino, Bytes, Ino, FileType);

/// The entries in the output of [`NameIndex::encode`], or `None` if the bytes
/// are not that.
pub fn decode_entries(data: &Bytes) -> Option<Vec<Entry>> {
    let count = u32::from_le_bytes(data.get(..4)?.try_into().ok()?) as usize;
    let mut out = Vec::with_capacity(count);
    let mut at = 4;
    for _ in 0..count {
        let head = data.get(at..at + 19)?;
        let dir = u64::from_le_bytes(head[..8].try_into().ok()?);
        let ino = u64::from_le_bytes(head[8..16].try_into().ok()?);
        let kind = FileType::from_u8(head[16]).ok()?;
        let len = u16::from_le_bytes([head[17], head[18]]) as usize;
        let name = at + 19..at + 19 + len;
        if name.end > data.len() {
            return None;
        }
        out.push((dir, data.slice(name.clone()), ino, kind));
        at = name.end;
    }
    (at == data.len()).then_some(out)
}

/// `hay` contains `needle`, which is lower case; ASCII letters match in either case.
fn contains(hay: &[u8], needle: &[u8]) -> bool {
    if needle.is_empty() {
        return true;
    }
    if hay.len() < needle.len() {
        return false;
    }
    let first = needle[0];
    (0..=hay.len() - needle.len()).any(|at| {
        hay[at].to_ascii_lowercase() == first
            && hay[at + 1..at + needle.len()]
                .iter()
                .zip(&needle[1..])
                .all(|(h, n)| h.to_ascii_lowercase() == *n)
    })
}

/// `name` matches the lower-case glob `pattern` (`*` any run, `?` any one byte).
fn glob_match(pattern: &[u8], name: &[u8]) -> bool {
    let (mut p, mut n) = (0, 0);
    let mut star: Option<(usize, usize)> = None;
    while n < name.len() {
        if p < pattern.len() && (pattern[p] == b'?' || pattern[p] == name[n].to_ascii_lowercase()) {
            p += 1;
            n += 1;
        } else if p < pattern.len() && pattern[p] == b'*' {
            star = Some((p, n));
            p += 1;
        } else if let Some((sp, sn)) = star {
            // let the last `*` take one more byte
            p = sp + 1;
            n = sn + 1;
            star = Some((sp, sn + 1));
        } else {
            return false;
        }
    }
    pattern[p..].iter().all(|&b| b == b'*')
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    struct Rng(u64);
    impl Rng {
        fn next(&mut self, below: u64) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 11) % below
        }
    }

    #[test]
    fn node_is_32_bytes() {
        assert_eq!(std::mem::size_of::<Node>(), 32);
    }

    /// Random inserts, removes and renames against a map that does the same.
    #[test]
    fn matches_a_map() {
        for seed in 1..6u64 {
            let mut rng = Rng(seed * 7919);
            let mut index = NameIndex::new(1);
            // (directory, name) -> (ino, kind); directories: ino -> (parent, name)
            let mut model: BTreeMap<(Ino, Vec<u8>), (Ino, FileType)> = BTreeMap::new();
            let mut dirs: Vec<Ino> = vec![1];
            let mut next_ino = 2;
            let name = |rng: &mut Rng| {
                format!("n{}{}", rng.next(40), "x".repeat(rng.next(60) as usize)).into_bytes()
            };
            let is_under = |model: &BTreeMap<(Ino, Vec<u8>), (Ino, FileType)>,
                            mut dir: Ino,
                            ancestor: Ino| loop {
                if dir == ancestor {
                    return true;
                }
                match model
                    .iter()
                    .find(|(_, v)| v.0 == dir && v.1 == FileType::Dir)
                {
                    Some((k, _)) => dir = k.0,
                    None => return false,
                }
            };
            for step in 0..6000 {
                let dir = dirs[rng.next(dirs.len() as u64) as usize];
                let n = name(&mut rng);
                match rng.next(10) {
                    0..=4 => {
                        if model.contains_key(&(dir, n.clone())) {
                            continue;
                        }
                        let kind = match rng.next(8) {
                            0 => FileType::Dir,
                            1 => FileType::Symlink,
                            _ => FileType::File,
                        };
                        if kind == FileType::Dir {
                            dirs.push(next_ino);
                        }
                        index.insert(dir, &n, next_ino, kind);
                        model.insert((dir, n), (next_ino, kind));
                        next_ino += 1;
                    }
                    5..=6 => {
                        // remove an entry of this directory (an empty one, if it is a directory)
                        let Some((key, value)) = model
                            .range((dir, vec![])..(dir + 1, vec![]))
                            .nth(rng.next(4) as usize)
                            .map(|(k, v)| (k.clone(), *v))
                        else {
                            if !model.contains_key(&(dir, n.clone())) {
                                assert!(!index.remove(dir, &n));
                            }
                            continue;
                        };
                        if value.1 == FileType::Dir {
                            if index.dir_is_empty(value.0) != Some(true) {
                                continue;
                            }
                            dirs.retain(|&d| d != value.0);
                        }
                        assert!(index.remove(key.0, &key.1));
                        model.remove(&key);
                    }
                    _ => {
                        let Some((key, value)) = model
                            .range((dir, vec![])..(dir + 1, vec![]))
                            .nth(rng.next(4) as usize)
                            .map(|(k, v)| (k.clone(), *v))
                        else {
                            continue;
                        };
                        let to = dirs[rng.next(dirs.len() as u64) as usize];
                        let target = model.get(&(to, n.clone())).copied();
                        // as the file system would refuse: into itself, or onto a directory
                        if value.1 == FileType::Dir && is_under(&model, to, value.0) {
                            continue;
                        }
                        if target.is_some_and(|t| t.1 == FileType::Dir) {
                            continue;
                        }
                        assert!(
                            index.rename(key.0, &key.1, to, &n),
                            "seed {seed} step {step}"
                        );
                        model.remove(&key);
                        model.insert((to, n), value);
                    }
                }
                if step % 500 == 0 {
                    check(&index, &model, &dirs);
                }
            }
            check(&index, &model, &dirs);
            // the same entries loaded in key order, as a mount does, give the same index
            let mut loaded = NameIndex::new(1);
            for ((dir, name), (ino, kind)) in &model {
                loaded.insert(*dir, name, *ino, *kind);
            }
            check(&loaded, &model, &dirs);
            // and so do the entries of its snapshot, in whatever order they come
            let mut entries = decode_entries(&Bytes::from(index.encode())).unwrap();
            assert_eq!(entries.len(), model.len());
            entries.reverse();
            let mut restored = NameIndex::with_capacity(1, entries.len());
            for (dir, name, ino, kind) in &entries {
                restored.insert(*dir, name, *ino, *kind);
            }
            check(&restored, &model, &dirs);
            assert!(decode_entries(&Bytes::from(
                index.encode()[..index.encode().len() - 1].to_vec()
            ))
            .is_none());
        }
    }

    fn check(index: &NameIndex, model: &BTreeMap<(Ino, Vec<u8>), (Ino, FileType)>, dirs: &[Ino]) {
        assert_eq!(index.len(), model.len());
        for ((dir, name), value) in model {
            assert_eq!(index.lookup(*dir, name), Some(*value));
        }
        assert_eq!(index.lookup(1, b"no such name"), None);
        for &dir in dirs {
            let want: Vec<DirEntry> = model
                .range((dir, vec![])..(dir + 1, vec![]))
                .map(|((_, name), (ino, kind))| DirEntry {
                    name: name.clone(),
                    ino: *ino,
                    kind: *kind,
                })
                .collect();
            assert_eq!(index.children(dir).unwrap(), want);
            assert_eq!(index.dir_is_empty(dir), Some(want.is_empty()));
        }
        // every entry is found by search, under a path that leads back to it
        let all = index.search(b"", usize::MAX);
        assert_eq!(all.len(), model.len());
        for found in all.iter().take(200) {
            let mut dir = 1;
            let mut last = None;
            for part in found.path[1..].split(|&b| b == b'/') {
                let (ino, kind) = index
                    .lookup(dir, part)
                    .expect("a path from search resolves");
                last = Some((ino, kind));
                dir = ino;
            }
            assert_eq!(last, Some((found.ino, found.kind)));
        }
    }

    #[test]
    fn names_are_reclaimed() {
        let mut index = NameIndex::new(1);
        let long = vec![b'a'; 200];
        for round in 0..2000u64 {
            let mut name = long.clone();
            name.extend_from_slice(round.to_string().as_bytes());
            index.insert(1, &name, 10 + round, FileType::File);
            if round > 0 {
                let mut old = long.clone();
                old.extend_from_slice((round - 1).to_string().as_bytes());
                assert!(index.remove(1, &old));
            }
        }
        assert_eq!(index.len(), 1);
        assert!(
            index.names.len() < 200 * 1024,
            "name buffer is {} bytes",
            index.names.len()
        );
        assert_eq!(index.nodes.len(), 3, "slots are reused");
    }

    #[test]
    fn search_patterns() {
        let mut index = NameIndex::new(1);
        index.insert(1, b"src", 2, FileType::Dir);
        index.insert(2, b"Main.rs", 3, FileType::File);
        index.insert(2, b"lib.rs", 4, FileType::File);
        index.insert(1, b"Cargo.toml", 5, FileType::File);
        index.insert(2, b"config", 6, FileType::Dir);
        index.insert(6, b"app.config.json", 7, FileType::File);
        let paths = |pattern: &str| {
            let mut found: Vec<String> = index
                .search(pattern.as_bytes(), 100)
                .into_iter()
                .map(|f| String::from_utf8(f.path).unwrap())
                .collect();
            found.sort();
            found
        };
        assert_eq!(
            paths("config"),
            ["/src/config", "/src/config/app.config.json"]
        );
        assert_eq!(paths("*.rs"), ["/src/Main.rs", "/src/lib.rs"]);
        assert_eq!(paths("MAIN*"), ["/src/Main.rs"]);
        assert_eq!(paths("???.rs"), ["/src/lib.rs"]);
        assert_eq!(paths("*.c*.json"), ["/src/config/app.config.json"]);
        assert_eq!(paths("nothing"), Vec::<String>::new());
        assert_eq!(index.search(b"", 2).len(), 2);
    }
}
