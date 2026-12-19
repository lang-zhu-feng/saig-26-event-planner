"""Independent venue studio configuration. Only configured origins may serve a session."""
from pathlib import Path
import os
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parent
PORT=int(os.environ.get('PORT','8626'))
HOST=os.environ.get('HOST','127.0.0.1')
PUBLIC=os.environ.get('PUBLIC_URL','').rstrip('/')
if PUBLIC:
    u=urlsplit(PUBLIC)
    if u.scheme!='https' or not u.hostname or u.username is not None or u.query or u.path or u.fragment:
        raise SystemExit('PUBLIC_URL 请填独立 HTTPS 源地址，不含路径、参数或凭据')
ACCEPTANCE=os.environ.get('SAIG_ACCEPTANCE')=='1'
if ACCEPTANCE and (HOST not in ('127.0.0.1','localhost') or PUBLIC):
    raise SystemExit('验收仅限本机独立数据目录')
STORE=Path(os.environ.get('SAIG_DATA',ROOT/('acceptance-data' if ACCEPTANCE else 'runtime'))).resolve()
if ACCEPTANCE and STORE==(ROOT/'runtime').resolve():
    raise SystemExit('验收不能使用正式库')
STORE.mkdir(exist_ok=True,parents=True)
DB=STORE/'store.sqlite'
if ACCEPTANCE and DB.exists() and not (STORE/'.acceptance').is_file():
    raise SystemExit('请使用空的验收目录')
if ACCEPTANCE:(STORE/'.acceptance').touch()
elif (STORE/'.acceptance').exists():raise SystemExit('请另配正式数据目录')
LOCAL={f'{h}:{PORT}' for h in ('localhost','127.0.0.1')}
def valid_origin(headers):
    host=headers.get('Host','')
    origin='http://'+host if host in LOCAL else PUBLIC
    return bool(origin and urlsplit(origin).netloc==host and headers.get('Origin',origin)==origin)

