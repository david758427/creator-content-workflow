"""Run from repository root with Python and Node dependencies installed."""
import os, subprocess, json, tempfile
from unittest.mock import patch

with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(DATABASE_PATH=tmp+'/test.sqlite', SECRET_KEY=os.urandom(32).hex(),
                      BEAGLE_AUTH_ORIGINS='http://localhost', AI_ENABLED='1')
    import app
    app.app.testing = True
    def login():
        c = app.app.test_client()
        assert c.get('/api/ai/settings').status_code == 401
        c.get('/')
        with c.session_transaction() as s:
            token = s['csrf_token']
        nonce = c.get('/api/auth/beagle/nonce').json['nonce']
        signed = subprocess.check_output(['node','--input-type=module','-e',r"""
            import {generateKeyPairSync} from 'node:crypto';
            import {bytesToBase58,signDetached} from '@decentnetwork/peer';
            const {privateKey,publicKey}=generateKeyPairSync('x25519');
            const userid=bytesToBase58(publicKey.export({format:'der',type:'spki'}).subarray(-32));
            const nonce=process.argv[1];
            const sig=Buffer.from(signDetached(privateKey.export({format:"der",type:"pkcs8"}).subarray(-32),Buffer.from('decent-auth\nhttp://localhost\n'+nonce))).toString('hex');
            console.log(JSON.stringify({userid,nonce,sig}));
        """,nonce])
        r = c.post('/api/auth/beagle',json=json.loads(signed),headers={'Origin':'http://localhost','X-CSRF-Token':token})
        assert r.status_code == 200,r.data
        return c

    c = login()
    def post(path, **data):
        with c.session_transaction() as s:
            token = s['csrf_token']
        r = c.post('/api/'+path,json=data,headers={'X-CSRF-Token':token})
        assert r.status_code in (200,201),r.data
        return r.json

    html = c.get('/').get_data(as_text=True)
    assert 'AI 未开放' in html and 'api_key' not in html and 'ai-chat-form' not in html
    assert c.get('/api/ai/settings').json['enabled'] is False
    for path in ['ai/settings','ai/chat','analyze']:
        assert c.post('/api/'+path,json={}).status_code == 503
    assert c.delete('/api/ai/settings').status_code == 503
    with patch('socket.getaddrinfo') as dns, patch('socket.socket.connect') as connect:
        post('favorites',profile_url='https://example.org/creator')
        post('profiles',name='演示创作者')
        col = post('columns',name='茶席',column_type='fixed')
        topic = post('topics',column_id=col['id'],title='新手如何泡茶')
        first = post('topics/%s/script'%topic['id'])
        assert first['content'] and not first['ai_generated']
        with patch.object(app,'template_script',side_effect=AssertionError('unexpected regeneration')):
            assert c.get('/').status_code == 200
            assert c.get('/api/topics').json[0]['script'] == first['content']
        with app.app.app_context():
            assert app.db().execute('SELECT count(*) FROM content_scripts').fetchone()[0] == 1
            assert tuple(app.db().execute('SELECT page_title,page_excerpt,analysis,recognized_at FROM favorite_bloggers').fetchone()) == ('','','','')
        dns.assert_not_called()
        connect.assert_not_called()
    assert login().get('/api/topics').json == []
    print('PASS Beagle, disabled AI, links only, saved original script, account isolation')
