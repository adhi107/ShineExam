"""Old data stays untouched; old clients retain the legacy parser contract."""
import io
from copy import deepcopy
from unittest.mock import patch
from test_secure_sessions import system


def attach_route(system):
    from routes.admin_exams import admin_exams_bp
    system.app.register_blueprint(admin_exams_bp,url_prefix='/api/admin/exams')


def test_new_import_does_not_modify_any_legacy_collections(system):
    attach_route(system)
    for name in ('documents','exams','questions','attempts','results','organizations'):
        system.db[name].insert_one({'legacyId':name,'name':'Existing data','filename':'old-file.pdf'})
    headers=system.session(system.admin)
    before=deepcopy({name: collection.documents for name,collection in system.db.collections.items()})
    response=system.client.post('/api/admin/exams/parse-document',headers=headers,
        data={'parserVersion':'2','file':(io.BytesIO(b'1. Choose A.\nA) Correct\nB) Incorrect\nAnswer: A'),'future.txt')})
    assert response.status_code==200,response.json
    assert response.json['questions'][0]['sourceFormatVersion']==2
    assert {name:collection.documents for name,collection in system.db.collections.items()}==before


def test_unversioned_upload_keeps_legacy_parser(system):
    attach_route(system)
    with patch('routes.admin_exams.parse_document_file',return_value=([{'id':'s','name':'General'}],[{
        'id':'old','type':'text','question':'Legacy','section':'s','marks':1,'options':[],'correctAnswer':''}])) as old:
        response=system.client.post('/api/admin/exams/parse-document',headers=system.session(system.admin),
            data={'file':(io.BytesIO(b'legacy'),'legacy.txt')})
    assert response.status_code==200
    old.assert_called_once_with(b'legacy','legacy.txt')
    assert 'sourceFormatVersion' not in response.json['questions'][0]


def test_parser_dependency_failure_has_actionable_error_without_trace(system):
    attach_route(system)
    with patch('services.parser_v2.http_api.parse_document_file',side_effect=RuntimeError('Tesseract OCR is not installed')):
        response=system.client.post('/api/admin/exams/parse-document',headers=system.session(system.admin),
            data={'parserVersion':'2','file':(io.BytesIO(b'image'),'scan.png')})
    assert response.status_code==503 and 'Tesseract' in response.json['error']
    assert 'trace' not in response.json


def test_legacy_default_tenant_questions_remain_readable_without_backfill(system):
    from bson import ObjectId
    attach_route(system)
    system.admin['tenantId']='default'
    exam=ObjectId()
    system.db.exams.insert_one({'_id':exam,'name':'Old exam','duration':30,'sections':[]})
    for number,version in [(1,None),(2,2)]:
        row={'_id':ObjectId(),'examId':exam,'question':f'Question {number}','type':'mcq','options':['A','B'],
             'correctAnswer':'A','section':'General','marks':1}
        if version: row['sourceFormatVersion']=version
        system.db.questions.insert_one(row)
    headers=system.session(system.admin)
    before=deepcopy({name:collection.documents for name,collection in system.db.collections.items()})
    response=system.client.get(f'/api/admin/exams/{exam}',headers=headers)
    assert response.status_code==200,response.json
    rows=response.json['test']['questions']
    assert len(rows)==2 and 'sourceFormatVersion' not in rows[0] and rows[1]['sourceFormatVersion']==2
    assert {name:collection.documents for name,collection in system.db.collections.items()}==before
