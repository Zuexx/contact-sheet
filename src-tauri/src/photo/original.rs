use std::fs::File;
use std::io::{self, BufReader};
use std::path::PathBuf;
use std::time::SystemTime;

pub struct Original {
    path: PathBuf,
}

impl Original {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn read(&self) -> io::Result<Vec<u8>> {
        self.must_be_a_file()?;
        std::fs::read(&self.path)
    }

    pub fn open(&self) -> io::Result<BufReader<File>> {
        self.must_be_a_file()?;
        Ok(BufReader::new(File::open(&self.path)?))
    }

    fn must_be_a_file(&self) -> io::Result<()> {
        if std::fs::metadata(&self.path)?.is_file() {
            Ok(())
        } else {
            Err(io::Error::new(io::ErrorKind::InvalidInput, tr!("不是一般的檔案", "Not a regular file")))
        }
    }

    pub fn file_name(&self) -> &str {
        self.path.file_name().and_then(|n| n.to_str()).unwrap_or_default()
    }

    pub fn modified(&self) -> io::Result<SystemTime> {
        std::fs::metadata(&self.path)?.modified()
    }
}
