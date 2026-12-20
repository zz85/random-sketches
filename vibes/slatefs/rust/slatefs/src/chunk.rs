//! How a chunk is stored, and the merge operator that makes partial writes blind.
//!
//! Overwriting 4 KiB in the middle of a 64 KiB chunk the obvious way reads the
//! chunk, changes it and writes all of it back. An LSM tree can do better: the
//! write is stored as a *patch* (a SlateDB merge operand) next to the chunk, and
//! SlateDB folds patches into the chunk when it reads the key or compacts it. A
//! partial write then costs no read and writes only its own bytes.
//!
//! A chunk value is one of
//!
//! - `[FULL] data`: the chunk's whole content;
//! - `[PATCH] ops`: changes to whatever is underneath, where each op is
//!   `[WRITE] offset:u32 len:u32 bytes` or `[CUT] len:u32` (truncate to `len`).
//!
//! Past the end of its content a chunk reads as zeros, and a `WRITE` past the end
//! fills the gap with zeros, as `pwrite` does.
//!
//! SlateDB may merge operands with each other before it has the value underneath
//! (the operator must be associative), so merging two patches gives a patch with
//! the same effect as applying one after the other. [`Patch`] keeps that in a
//! canonical, bounded form: the smallest cut, and the bytes written since.

use bytes::{BufMut, Bytes, BytesMut};
use slatedb::{MergeOperator, MergeOperatorError};

const FULL: u8 = 0;
const PATCH: u8 = 1;
const WRITE: u8 = 1;
const CUT: u8 = 2;

fn corrupt(what: &str) -> MergeOperatorError {
    MergeOperatorError::Callback {
        message: format!("chunk value: {what}"),
    }
}

/// Encodes a chunk's whole content.
pub fn encode_full(data: &[u8]) -> Bytes {
    let mut b = BytesMut::with_capacity(1 + data.len());
    b.put_u8(FULL);
    b.put_slice(data);
    b.freeze()
}

/// The content of a stored chunk value.
pub fn decode(value: Bytes) -> Result<Bytes, MergeOperatorError> {
    match value.first() {
        Some(&FULL) => Ok(value.slice(1..)),
        Some(&PATCH) => {
            // A patch with nothing underneath: its effect on an empty chunk.
            let mut data = Vec::new();
            apply(&mut data, &value[1..])?;
            Ok(Bytes::from(data))
        }
        Some(_) => Err(corrupt("unknown tag")),
        None => Err(corrupt("empty")),
    }
}

fn read_u32(ops: &[u8], at: usize) -> Result<u32, MergeOperatorError> {
    ops.get(at..at + 4)
        .map(|b| u32::from_le_bytes(b.try_into().unwrap()))
        .ok_or_else(|| corrupt("truncated op"))
}

/// Calls `write` or `cut` for each op in an encoded op list.
fn each_op(
    ops: &[u8],
    mut write: impl FnMut(u32, &[u8]),
    mut cut: impl FnMut(u32),
) -> Result<(), MergeOperatorError> {
    let mut at = 0;
    while at < ops.len() {
        match ops[at] {
            WRITE => {
                let offset = read_u32(ops, at + 1)?;
                let len = read_u32(ops, at + 5)? as usize;
                let data = ops
                    .get(at + 9..at + 9 + len)
                    .ok_or_else(|| corrupt("truncated write"))?;
                write(offset, data);
                at += 9 + len;
            }
            CUT => {
                cut(read_u32(ops, at + 1)?);
                at += 5;
            }
            _ => return Err(corrupt("unknown op")),
        }
    }
    Ok(())
}

/// `pwrite` on a buffer: zero-fills a gap before `offset`.
pub(crate) fn write_at(data: &mut Vec<u8>, offset: usize, bytes: &[u8]) {
    if data.len() < offset {
        data.resize(offset, 0);
    }
    let overlap = (data.len() - offset).min(bytes.len());
    data[offset..offset + overlap].copy_from_slice(&bytes[..overlap]);
    data.extend_from_slice(&bytes[overlap..]);
}

/// Applies an encoded op list to a chunk's content.
fn apply(data: &mut Vec<u8>, ops: &[u8]) -> Result<(), MergeOperatorError> {
    let cell = std::cell::RefCell::new(data);
    each_op(
        ops,
        |offset, bytes| write_at(&mut cell.borrow_mut(), offset as usize, bytes),
        |len| cell.borrow_mut().truncate(len as usize),
    )
}

/// Changes to a chunk whose current content is not at hand.
///
/// Its effect on a chunk: truncate it to `cut` (if any); take the bytes of
/// `data` for every range in `written` and for everything from `cut` on; and
/// zero-fill it to the length of `data` if it is shorter. `data` is what the
/// same ops make of an empty chunk.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Patch {
    /// The patched bytes, at their offsets; bytes outside `written` and below
    /// `cut` are padding and mean nothing.
    data: Vec<u8>,
    /// The smallest length the chunk was truncated to.
    cut: Option<u32>,
    /// Sorted, disjoint, non-adjacent ranges written below `cut`.
    written: Vec<(u32, u32)>,
}

impl Patch {
    pub fn new() -> Patch {
        Patch::default()
    }

    /// Bytes held in memory.
    pub fn len(&self) -> usize {
        self.data.len()
    }

    pub fn is_empty(&self) -> bool {
        self.data.is_empty() && self.cut.is_none()
    }

    /// True if the patch replaces the chunk whatever it held: it is its content.
    pub fn is_full(&self) -> bool {
        self.cut == Some(0)
    }

    /// The content, for a patch that [`is_full`](Self::is_full).
    pub fn into_content(self) -> Vec<u8> {
        self.data
    }

    /// The content, for a patch that [`is_full`](Self::is_full).
    pub fn content(&self) -> &[u8] {
        &self.data
    }

    pub fn write(&mut self, offset: u32, bytes: &[u8]) {
        write_at(&mut self.data, offset as usize, bytes);
        if bytes.is_empty() {
            return; // only extends the chunk to `offset`
        }
        let limit = self.cut.unwrap_or(u32::MAX);
        let (start, end) = (offset.min(limit), (offset + bytes.len() as u32).min(limit));
        if start >= end {
            return; // all of it is past the cut, where every byte counts anyway
        }
        // Merge [start, end) into the sorted range list.
        let mut merged = (start, end);
        let mut out = Vec::with_capacity(self.written.len() + 1);
        let mut placed = false;
        for &(s, e) in &self.written {
            if e < merged.0 {
                out.push((s, e));
            } else if s > merged.1 {
                if !placed {
                    out.push(merged);
                    placed = true;
                }
                out.push((s, e));
            } else {
                merged = (merged.0.min(s), merged.1.max(e));
            }
        }
        if !placed {
            out.push(merged);
        }
        self.written = out;
    }

    pub fn cut(&mut self, len: u32) {
        self.data.truncate(len as usize);
        if self.cut.is_none_or(|c| len < c) {
            self.cut = Some(len);
            self.written.retain_mut(|range| {
                range.1 = range.1.min(len);
                range.0 < range.1
            });
        }
    }

    /// The chunk's content after the patch, given its content before.
    pub fn apply_to(&self, base: &[u8]) -> Vec<u8> {
        let keep = base.len().min(self.cut.map_or(usize::MAX, |c| c as usize));
        let mut out = Vec::with_capacity(keep.max(self.data.len()));
        out.extend_from_slice(&base[..keep]);
        for &(start, end) in &self.written {
            write_at(
                &mut out,
                start as usize,
                &self.data[start as usize..end as usize],
            );
        }
        if let Some(cut) = self.cut {
            let cut = cut as usize;
            if self.data.len() > cut {
                write_at(&mut out, cut, &self.data[cut..]);
            }
        }
        if out.len() < self.data.len() {
            out.resize(self.data.len(), 0);
        }
        out
    }

    /// The patch as a stored value (a merge operand).
    pub fn encode(&self) -> Bytes {
        let mut b = BytesMut::with_capacity(16 + self.data.len());
        b.put_u8(PATCH);
        if let Some(cut) = self.cut {
            b.put_u8(CUT);
            b.put_u32_le(cut);
        }
        let put = |b: &mut BytesMut, start: usize, end: usize| {
            b.put_u8(WRITE);
            b.put_u32_le(start as u32);
            b.put_u32_le((end - start) as u32);
            b.put_slice(&self.data[start..end]);
        };
        let mut covered = 0;
        for &(start, end) in &self.written {
            put(&mut b, start as usize, end as usize);
            covered = end as usize;
        }
        if let Some(cut) = self.cut {
            if self.data.len() > cut as usize {
                put(&mut b, cut as usize, self.data.len());
                covered = self.data.len();
            }
        }
        if covered < self.data.len() {
            // An empty write: the chunk is at least this long (zero-filled).
            put(&mut b, self.data.len(), self.data.len());
        }
        b.freeze()
    }

    fn absorb(&mut self, ops: &[u8]) -> Result<(), MergeOperatorError> {
        let cell = std::cell::RefCell::new(self);
        each_op(
            ops,
            |offset, bytes| cell.borrow_mut().write(offset, bytes),
            |len| cell.borrow_mut().cut(len),
        )
    }
}

/// The merge operator a SlateFS database must be opened with.
///
/// For chunk keys it folds patches as described in the module documentation. For
/// any other key the newest operand wins.
pub struct ChunkMerge;

impl MergeOperator for ChunkMerge {
    fn merge(
        &self,
        key: &Bytes,
        existing: Option<Bytes>,
        value: Bytes,
    ) -> Result<Bytes, MergeOperatorError> {
        self.merge_batch(key, existing, std::slice::from_ref(&value))
    }

    fn merge_batch(
        &self,
        key: &Bytes,
        existing: Option<Bytes>,
        operands: &[Bytes],
    ) -> Result<Bytes, MergeOperatorError> {
        if key.first() != Some(&b'c') {
            return operands
                .last()
                .cloned()
                .or(existing)
                .ok_or(MergeOperatorError::EmptyBatch);
        }
        // A full value replaces everything before it.
        let (base, rest) = match operands.iter().rposition(|op| op.first() == Some(&FULL)) {
            Some(i) => (Some(&operands[i]), &operands[i + 1..]),
            None => (existing.as_ref(), operands),
        };
        if rest.is_empty() {
            return base.cloned().ok_or(MergeOperatorError::EmptyBatch);
        }
        for op in rest {
            if op.first() != Some(&PATCH) {
                return Err(corrupt("operand is not a patch"));
            }
        }
        match base {
            Some(base) if base.first() == Some(&FULL) => {
                let mut content = base[1..].to_vec();
                for op in rest {
                    apply(&mut content, &op[1..])?;
                }
                Ok(encode_full(&content))
            }
            Some(base) if base.first() != Some(&PATCH) => Err(corrupt("unknown tag")),
            base => {
                let mut patch = Patch::new();
                if let Some(base) = base {
                    patch.absorb(&base[1..])?;
                }
                for op in rest {
                    patch.absorb(&op[1..])?;
                }
                if patch.is_full() {
                    return Ok(encode_full(&patch.into_content()));
                }
                Ok(patch.encode())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny deterministic generator, so the test needs no dependency.
    struct Rng(u64);
    impl Rng {
        fn next(&mut self, below: u32) -> u32 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 16) as u32 % below
        }
    }

    fn random_patch(rng: &mut Rng) -> Patch {
        let mut patch = Patch::new();
        for _ in 0..rng.next(4) + 1 {
            if rng.next(5) == 0 {
                patch.cut(rng.next(120));
            } else {
                let len = rng.next(30) + 1;
                let bytes: Vec<u8> = (0..len).map(|_| rng.next(255) as u8 + 1).collect();
                patch.write(rng.next(100), &bytes);
            }
        }
        patch
    }

    fn content(value: &Bytes) -> Vec<u8> {
        decode(value.clone()).unwrap().to_vec()
    }

    /// What a stored value makes of chunks of several lengths: two values are
    /// interchangeable only if they agree on all of them.
    fn effects(value: &Bytes) -> Vec<Vec<u8>> {
        let key = Bytes::from_static(b"c-key");
        [0usize, 7, 60, 150]
            .iter()
            .map(|&len| {
                let base = encode_full(&vec![0xEE; len]);
                content(&ChunkMerge.merge(&key, Some(base), value.clone()).unwrap())
            })
            .chain(std::iter::once(content(value)))
            .collect()
    }

    #[test]
    fn patch_matches_direct_application() {
        let mut rng = Rng(42);
        for round in 0..2000 {
            let base: Vec<u8> = (0..rng.next(120)).map(|_| 0xEE).collect();
            let mut direct = base.clone();
            let mut patch = Patch::new();
            for _ in 0..rng.next(6) + 1 {
                if rng.next(4) == 0 {
                    let len = rng.next(130);
                    direct.truncate(len as usize);
                    patch.cut(len);
                } else {
                    let offset = rng.next(110);
                    let bytes: Vec<u8> = (0..rng.next(25) + 1)
                        .map(|_| rng.next(200) as u8 + 1)
                        .collect();
                    write_at(&mut direct, offset as usize, &bytes);
                    patch.write(offset, &bytes);
                }
            }
            assert_eq!(patch.apply_to(&base), direct, "round {round}: in memory");
            // the stored form has the same effect, through the operator
            let merged = ChunkMerge
                .merge(
                    &Bytes::from_static(b"c"),
                    Some(encode_full(&base)),
                    patch.encode(),
                )
                .unwrap();
            assert_eq!(content(&merged), direct, "round {round}: stored");
        }
    }

    #[test]
    fn merging_is_associative() {
        let key = Bytes::from_static(b"c-key");
        let mut rng = Rng(7);
        for round in 0..3000 {
            let base = (rng.next(3) > 0).then(|| {
                let data: Vec<u8> = (0..rng.next(100)).map(|_| 0xEE).collect();
                encode_full(&data)
            });
            let ops: Vec<Bytes> = (0..rng.next(4) + 2)
                .map(|_| random_patch(&mut rng).encode())
                .collect();
            // oldest to newest in one go
            let all = ChunkMerge.merge_batch(&key, base.clone(), &ops).unwrap();
            // one at a time from the oldest
            let mut left = base.clone();
            for op in &ops {
                left = Some(ChunkMerge.merge(&key, left, op.clone()).unwrap());
            }
            // the operands with each other first, the base last
            let split = 1 + rng.next(ops.len() as u32 - 1) as usize;
            let newer = ChunkMerge.merge_batch(&key, None, &ops[split..]).unwrap();
            let older = ChunkMerge
                .merge_batch(&key, base.clone(), &ops[..split])
                .unwrap();
            let right = ChunkMerge.merge(&key, Some(older), newer).unwrap();
            let operands_first = {
                let folded = ChunkMerge.merge_batch(&key, None, &ops).unwrap();
                match base.clone() {
                    Some(base) => ChunkMerge.merge(&key, Some(base), folded).unwrap(),
                    None => folded,
                }
            };
            let want = effects(&all);
            assert_eq!(
                effects(&left.unwrap()),
                want,
                "round {round}: one at a time"
            );
            assert_eq!(effects(&right), want, "round {round}: split at {split}");
            assert_eq!(
                effects(&operands_first),
                want,
                "round {round}: operands first"
            );
        }
    }

    #[test]
    fn other_keys_take_the_newest_operand() {
        let key = Bytes::from_static(b"x:counter");
        let merged = ChunkMerge
            .merge_batch(
                &key,
                Some(Bytes::from_static(b"old")),
                &[Bytes::from_static(b"a"), Bytes::from_static(b"b")],
            )
            .unwrap();
        assert_eq!(&merged[..], b"b");
    }
}
