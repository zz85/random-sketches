use std::fmt;

/// File system errors, one per errno the API can return.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FsError {
    NotFound,
    Exists,
    NotDir,
    IsDir,
    NotEmpty,
    Invalid(&'static str),
    BadFd,
    NameTooLong,
    Loop,
    TooLarge,
    /// The database underneath failed.
    Db(String),
    /// The blob store failed.
    Io(String),
    /// A stored record could not be decoded.
    Corrupt(String),
}

impl FsError {
    /// The errno name, for callers that speak POSIX.
    pub fn code(&self) -> &'static str {
        match self {
            FsError::NotFound => "ENOENT",
            FsError::Exists => "EEXIST",
            FsError::NotDir => "ENOTDIR",
            FsError::IsDir => "EISDIR",
            FsError::NotEmpty => "ENOTEMPTY",
            FsError::Invalid(_) => "EINVAL",
            FsError::BadFd => "EBADF",
            FsError::NameTooLong => "ENAMETOOLONG",
            FsError::Loop => "ELOOP",
            FsError::TooLarge => "EFBIG",
            FsError::Db(_) | FsError::Io(_) | FsError::Corrupt(_) => "EIO",
        }
    }
}

impl fmt::Display for FsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            FsError::NotFound => write!(f, "ENOENT: no such file or directory"),
            FsError::Exists => write!(f, "EEXIST: file exists"),
            FsError::NotDir => write!(f, "ENOTDIR: not a directory"),
            FsError::IsDir => write!(f, "EISDIR: is a directory"),
            FsError::NotEmpty => write!(f, "ENOTEMPTY: directory not empty"),
            FsError::Invalid(why) => write!(f, "EINVAL: {why}"),
            FsError::BadFd => write!(f, "EBADF: bad file descriptor"),
            FsError::NameTooLong => write!(f, "ENAMETOOLONG: file name too long"),
            FsError::Loop => write!(f, "ELOOP: too many levels of symbolic links"),
            FsError::TooLarge => write!(f, "EFBIG: file too large"),
            FsError::Db(e) => write!(f, "EIO: database: {e}"),
            FsError::Io(e) => write!(f, "EIO: blob store: {e}"),
            FsError::Corrupt(e) => write!(f, "EIO: corrupt record: {e}"),
        }
    }
}

impl std::error::Error for FsError {}

impl From<slatedb::Error> for FsError {
    fn from(e: slatedb::Error) -> Self {
        FsError::Db(e.to_string())
    }
}

pub type Result<T> = std::result::Result<T, FsError>;
