"""Build a reviewed parser-only overlay; never copy auth, environment, DB or uploads."""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import zipfile

ROOT=Path(__file__).resolve().parents[2]
FILES=[
 'backend/routes/admin_exams.py', 'backend/routes/answerer.py',
 'frontend/src/components/DocumentQuestionUploader.tsx', 'frontend/src/components/ParserPreviewModal.tsx',
 'frontend/src/components/QuestionPanel.tsx', 'frontend/src/components/SourceText.tsx',
 'frontend/src/components/TestBuilder.tsx', 'frontend/src/components/TestEditor.tsx', 'frontend/src/types/visual.ts',
]


def git(*args):
    return subprocess.check_output(['git','-c','safe.directory='+str(ROOT),*args],cwd=ROOT)


def digest(data): return hashlib.sha256(data.replace(b'\r\n',b'\n')).hexdigest()


def build():
    output=ROOT/'build'/'deliverables'/'parser-compatibility-upgrade.zip'
    output.parent.mkdir(parents=True,exist_ok=True)
    tracked=set(git('ls-files').decode().splitlines())
    files=FILES+[path.relative_to(ROOT).as_posix() for path in (ROOT/'backend/services/parser_v2').glob('*.py')]
    protected=['backend/app.py','backend/config/db.py','backend/routes/auth_routes.py','backend/utils/tenant.py',
               'backend/utils/security.py','backend/routes/student_test_series.py','backend/routes/learning_resources.py',
               'frontend/src/App.tsx','frontend/src/services/api.ts','frontend/src/index.tsx']
    manifest={'baseCommit':git('rev-parse','HEAD').decode().strip(),'scope':'new-document-imports-only','files':[],
              'protected':[{'path':name,'sha256':digest(git('show','HEAD:'+name))} for name in protected]}
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
        for name in files:
            before=git('show','HEAD:'+name) if name in tracked else None
            after=(ROOT/name).read_bytes()
            if name=='backend/routes/answerer.py':
                # Exclude earlier auth/autosave/submission edits in the working tree.
                text=before.decode()
                text,count=re.subn(r'^(\s*)"question": q.get\("question"\),$',
                    lambda match:match.group(0)+'\n'+match.group(1)+'**({"sourceFormatVersion": 2} if q.get("sourceFormatVersion") == 2 else {}),',text,flags=re.M)
                assert count
                after=text.encode()
            if before is not None and digest(before)==digest(after): continue
            manifest['files'].append({'path':name,'before':digest(before) if before is not None else None,'after':digest(after)})
            archive.writestr('payload/'+name,after)
        archive.writestr('manifest.json',json.dumps(manifest,indent=2))
        archive.writestr('apply_overlay.py',(ROOT/'deploy/compatibility/apply_overlay.py').read_bytes())
        readme=ROOT/'deploy/compatibility/README.md'
        if readme.exists(): archive.writestr('README.md',readme.read_bytes())
    print('Prepared '+str(output)+' ('+str(len(manifest['files']))+' source files). No deployment performed.')
    return output


if __name__=='__main__': build()
