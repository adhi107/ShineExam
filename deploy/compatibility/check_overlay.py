"""Validate overlay only in a new workspace copy of the tracked baseline."""
import ast
import io
import json
from pathlib import Path
import tarfile
import uuid
import zipfile
from build_overlay import ROOT, build, git, digest
from apply_overlay import apply


package=build()
target=(ROOT/'build'/('compatibility-qa-'+uuid.uuid4().hex[:8])).resolve(); target.mkdir(parents=True)
with tarfile.open(fileobj=io.BytesIO(git('archive','HEAD','backend','frontend'))) as archive:
    for item in archive:
        destination=(target/item.name).resolve()
        assert target in destination.parents
        if item.isdir(): destination.mkdir(parents=True,exist_ok=True)
        elif item.isfile():
            assert '.env' not in destination.name or destination.name.endswith('.example')
            destination.parent.mkdir(parents=True,exist_ok=True); destination.write_bytes(archive.extractfile(item).read())
before={path.relative_to(target).as_posix():digest(path.read_bytes()) for path in target.rglob('*') if path.is_file()}
dummy=target/'backend/uploads/legacy-test-file.txt'; dummy.parent.mkdir(exist_ok=True); dummy.write_text('Synthetic existing upload')
environment=target/'backend/.env'; environment.write_text('LOCAL_COMPATIBILITY_FIXTURE_ONLY=true\n')
count=apply(package,target,False)
assert not (target/'backend/services/parser_v2').exists()
apply(package,target,True)
with zipfile.ZipFile(package) as archive: manifest=json.loads(archive.read('manifest.json'))
allowed={row['path'] for row in manifest['files']}
for name,value in before.items():
    if name not in allowed: assert digest((target/name).read_bytes())==value,name
for forbidden in ['backend/app.py','backend/config/db.py','backend/routes/auth_routes.py','backend/utils/tenant.py',
                  'backend/services/document_parser.py','backend/services/multimodal_parser.py','backend/services/ocr_service.py']:
    assert forbidden not in allowed
assert dummy.read_text()=='Synthetic existing upload'
assert environment.read_text()=='LOCAL_COMPATIBILITY_FIXTURE_ONLY=true\n'
assert apply(package,target,True)==0
protected_file=target/'backend/routes/auth_routes.py'
protected_bytes=protected_file.read_bytes()
protected_file.write_bytes(protected_bytes+b'\n# Simulated unrelated auth change\n')
try:
    try: apply(package,target,True)
    except ValueError as error: assert 'Application baseline mismatch' in str(error)
    else: raise AssertionError('Expected protected application baseline check')
finally: protected_file.write_bytes(protected_bytes)
for path in (target/'backend').rglob('*.py'): ast.parse(path.read_text(encoding='utf-8-sig'))
# Simulate a different deployed source revision. Preflight must stop before writes.
changed=target/'backend/routes/admin_exams.py'; changed.write_text(changed.read_text()+'\n# unrelated server edit\n')
try: apply(package,target,True)
except ValueError as error: assert 'Version mismatch' in str(error)
else: raise AssertionError('Expected fail-closed version check')
changed.write_bytes((ROOT/'backend/routes/admin_exams.py').read_bytes())
report={'candidate':str(target),'changedFiles':count,'unchangedBaselineFiles':len(before)-len(allowed.intersection(before)),
        'checks':['read-only preflight','no environment/upload mutations','auth/database/legacy-parser exclusion','protected application baseline rejection','idempotent apply','server version mismatch rejection','backend syntax']}
(ROOT/'build/compatibility-check.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
