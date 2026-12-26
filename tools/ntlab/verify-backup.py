"""Read an offline release backup in a disposable private copy. No live DB access."""
import argparse
import hashlib
from pathlib import Path
import os
import shutil
import sqlite3
import tempfile

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def check(root):
    if root.is_symlink() or (root/'db').is_symlink() or root.resolve()==Path('/var/lib/ntlab03'):
        raise ValueError('Use an offline backup directory')
    database=root/'db/devices.sqlite'
    server=root/'server.cjs'
    wal=database.with_name(database.name+'-wal')
    files=[database,server]
    if wal.exists():
        files.append(wal)
    if any(f.is_symlink() or not f.is_file() or not f.stat().st_size for f in [database,server]) or wal.is_symlink():
        raise ValueError('Backup incomplete')
    original={f:digest(f) for f in files}
    with tempfile.TemporaryDirectory(prefix='nt-backup-') as tmp:
        copy=Path(tmp)
        for f in files:
            shutil.copyfile(f,copy/f.name)
            if digest(copy/f.name)!=original[f]:
                raise ValueError('Copy mismatch')
        db=sqlite3.connect((copy/database.name).as_uri()+'?mode=ro',uri=True)
        try:
            db.execute('PRAGMA trusted_schema=OFF')
            if db.execute('PRAGMA integrity_check').fetchall()!=[('ok',)] or db.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('Integrity check failed')
            for table in ('members','users','direct','msgs','activity','exit_requests'):
                db.execute('SELECT 1 FROM '+table+' LIMIT 1').fetchone()
            print('PASS isolated database integrity, foreign keys, table access and copy checks')
        finally:
            db.close()
    if any(digest(f)!=expected for f,expected in original.items()):
        raise ValueError('Source changed during verification')
    print('PASS backup files unchanged')
if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backup',type=Path)
    try:
        check(parser.parse_args().backup)
    except (sqlite3.Error,OSError,ValueError) as e:
        raise SystemExit('Backup check failed: '+type(e).__name__) from None
