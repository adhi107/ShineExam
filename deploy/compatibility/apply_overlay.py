"""Check by default. Apply only after separately approved deployment planning."""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
import shutil
import uuid
import zipfile


def digest(data): return hashlib.sha256(data.replace(b'\r\n',b'\n')).hexdigest()


def inspect(archive, target):
    target=target.resolve(); manifest=json.loads(archive.read('manifest.json')); changes=[]
    for record in manifest.get('protected',[]):
        path=(target/record['path']).resolve()
        if target not in path.parents or not path.is_file() or digest(path.read_bytes())!=record['sha256']:
            raise ValueError('Application baseline mismatch; no files changed. Review: '+record['path'])
    for record in manifest['files']:
        name=record['path']; path=(target/name).resolve()
        if target not in path.parents: raise ValueError('Unsafe target path')
        if name.startswith(('backend/uploads/','uploads/')) or '/.env' in name:
            raise ValueError('Data/environment files are forbidden')
        data=archive.read('payload/'+name)
        if digest(data)!=record['after']: raise ValueError('Payload integrity check failed: '+name)
        current=digest(path.read_bytes()) if path.exists() else None
        if current==record['after']: continue
        if current!=record['before']:
            raise ValueError('Version mismatch; no files changed. Review this server file first: '+name)
        changes.append((path,data))
    return changes


def apply(package, target, write=False):
    with zipfile.ZipFile(package) as archive: changes=inspect(archive,target)
    if not write: return len(changes)
    backup=target/'.parser-upgrade-backups'/(datetime.now().strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:8])
    for path,data in changes:
        if path.exists():
            saved=backup/path.relative_to(target.resolve()); saved.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(path,saved)
    for path,data in changes:
        path.parent.mkdir(parents=True,exist_ok=True)
        temporary=path.with_name(path.name+'.parser-upgrade-'+uuid.uuid4().hex)
        temporary.write_bytes(data); temporary.replace(path)
    return len(changes)


if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--package',type=Path,required=True); parser.add_argument('--target',type=Path,required=True)
    parser.add_argument('--apply',action='store_true'); args=parser.parse_args()
    try:
        count=apply(args.package,args.target.resolve(),args.apply)
        print(('Applied' if args.apply else 'Checked')+' '+str(count)+' compatible source changes. No database, uploads, configuration or service restart was performed.')
    except ValueError as error: parser.exit(1,str(error)+'\n')
