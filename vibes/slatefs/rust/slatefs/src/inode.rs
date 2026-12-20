use crate::error::{FsError, Result};
use crate::Ino;
use bytes::{Buf, BufMut, Bytes, BytesMut};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum FileType {
    File = 1,
    Dir = 2,
    Symlink = 3,
}

impl FileType {
    pub fn from_u8(v: u8) -> Result<FileType> {
        match v {
            1 => Ok(FileType::File),
            2 => Ok(FileType::Dir),
            3 => Ok(FileType::Symlink),
            other => Err(FsError::Corrupt(format!("file type {other}"))),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            FileType::File => "file",
            FileType::Dir => "dir",
            FileType::Symlink => "symlink",
        }
    }
}

/// The stored inode. Times are nanoseconds since the Unix epoch.
#[derive(Debug, Clone, PartialEq)]
pub struct Inode {
    pub ino: Ino,
    pub kind: FileType,
    /// Permission bits.
    pub mode: u32,
    pub nlink: u32,
    pub uid: u32,
    pub gid: u32,
    pub size: u64,
    pub atime: i64,
    pub mtime: i64,
    pub ctime: i64,
    pub btime: i64,
    /// For a directory, the directory that holds it (the root holds itself).
    pub parent: Ino,
    /// A small file's whole content, or a symlink's target. A file with inline
    /// data has no chunks.
    pub inline: Option<Bytes>,
    /// The file's data is in a blob (see [`crate::blob`]); it has no chunks.
    pub blob: bool,
}

const VERSION: u8 = 1;

impl Inode {
    pub fn encode(&self) -> Bytes {
        let inline_len = self.inline.as_ref().map_or(0, |b| b.len());
        let mut b = BytesMut::with_capacity(75 + inline_len);
        b.put_u8(VERSION);
        b.put_u8(self.kind as u8);
        b.put_u32_le(self.mode);
        b.put_u32_le(self.nlink);
        b.put_u32_le(self.uid);
        b.put_u32_le(self.gid);
        b.put_u64_le(self.size);
        b.put_i64_le(self.atime);
        b.put_i64_le(self.mtime);
        b.put_i64_le(self.ctime);
        b.put_i64_le(self.btime);
        b.put_u64_le(self.parent);
        // 0: chunks, 1: inline data follows, 2: a blob
        match &self.inline {
            Some(data) => {
                b.put_u8(1);
                b.put_slice(data);
            }
            None => b.put_u8(if self.blob { 2 } else { 0 }),
        }
        b.freeze()
    }

    pub fn decode(ino: Ino, mut v: Bytes) -> Result<Inode> {
        if v.len() < 67 {
            return Err(FsError::Corrupt(format!("inode {ino}: {} bytes", v.len())));
        }
        let version = v.get_u8();
        if version != VERSION {
            return Err(FsError::Corrupt(format!("inode {ino}: version {version}")));
        }
        let kind = FileType::from_u8(v.get_u8())?;
        let mode = v.get_u32_le();
        let nlink = v.get_u32_le();
        let uid = v.get_u32_le();
        let gid = v.get_u32_le();
        let size = v.get_u64_le();
        let atime = v.get_i64_le();
        let mtime = v.get_i64_le();
        let ctime = v.get_i64_le();
        let btime = v.get_i64_le();
        let parent = v.get_u64_le();
        let tag = v.get_u8();
        let inline = (tag == 1).then_some(v);
        let blob = tag == 2;
        Ok(Inode {
            ino,
            kind,
            mode,
            nlink,
            uid,
            gid,
            size,
            atime,
            mtime,
            ctime,
            btime,
            parent,
            inline,
            blob,
        })
    }
}

/// What `stat` reports.
#[derive(Debug, Clone, PartialEq)]
pub struct Stat {
    pub ino: Ino,
    pub kind: FileType,
    pub mode: u32,
    pub nlink: u32,
    pub uid: u32,
    pub gid: u32,
    pub size: u64,
    pub atime: i64,
    pub mtime: i64,
    pub ctime: i64,
    pub btime: i64,
    /// The file's data is in a blob, outside the database.
    pub blob: bool,
}

impl From<&Inode> for Stat {
    fn from(i: &Inode) -> Stat {
        Stat {
            ino: i.ino,
            kind: i.kind,
            mode: i.mode,
            nlink: i.nlink,
            uid: i.uid,
            gid: i.gid,
            size: i.size,
            atime: i.atime,
            mtime: i.mtime,
            ctime: i.ctime,
            btime: i.btime,
            blob: i.blob,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct DirEntry {
    pub name: Vec<u8>,
    pub ino: Ino,
    pub kind: FileType,
}

pub(crate) fn encode_dirent(ino: Ino, kind: FileType) -> Bytes {
    let mut b = BytesMut::with_capacity(9);
    b.put_u64_le(ino);
    b.put_u8(kind as u8);
    b.freeze()
}

pub(crate) fn decode_dirent(mut v: Bytes) -> Result<(Ino, FileType)> {
    if v.len() < 9 {
        return Err(FsError::Corrupt(format!(
            "directory entry: {} bytes",
            v.len()
        )));
    }
    let ino = v.get_u64_le();
    Ok((ino, FileType::from_u8(v.get_u8())?))
}
