#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
墨韵字帖 - 用户反馈 / 功能许愿 接收服务
零第三方依赖，兼容 Python 3.6。监听 127.0.0.1:8899，由 nginx 反代 /api/feedback/*。
数据存储：data/feedback.json（不在 web 根目录，浏览器无法直接下载）。
"""
import os
import json
import time
import uuid
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

BASE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE, 'data')
DATA_FILE = os.path.join(DATA_DIR, 'feedback.json')
CONFIG_FILE = os.path.join(BASE, 'config.json')

# 简单配置读取（管理密码与邮件配置都放 config.json，避免写死在代码里）
def load_config():
    try:
        with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}

CFG = load_config()
ADMIN_PASSWORD = CFG.get('admin_password', 'YAnjXTOVdnqi')

MAX_ITEMS = 5000
CONTENT_MAX = 2000
CONTACT_MAX = 200

_lock = threading.Lock()
_tokens = {}  # token -> expire timestamp


def _read():
    try:
        with open(DATA_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception:
        return []


def _write(items):
    if not os.path.isdir(DATA_DIR):
        os.makedirs(DATA_DIR)
    tmp = DATA_FILE + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
    os.replace(tmp, DATA_FILE)


def _new_token():
    import secrets
    t = secrets.token_urlsafe(24)
    _tokens[t] = time.time() + 7 * 24 * 3600  # 7 天有效
    # 清理过期
    now = time.time()
    for k in list(_tokens):
        if _tokens[k] < now:
            _tokens.pop(k, None)
    return t


def _valid(token):
    return bool(token) and _tokens.get(token, 0) > time.time()


class Handler(BaseHTTPRequestHandler):
    server_version = 'MoyunFeedback/1.0'

    def log_message(self, fmt, *args):
        sys_stamp = time.strftime('%Y-%m-%d %H:%M:%S')
        print('[%s] %s' % (sys_stamp, fmt % args))

    # ---------- helpers ----------
    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length <= 0 or length > 65536:
                return {}
            raw = self.rfile.read(length)
            return json.loads(raw.decode('utf-8'))
        except Exception:
            return {}

    def _client_ip(self):
        return self.headers.get('X-Real-IP') or self.headers.get('X-Forwarded-For', '').split(',')[0].strip() or self.client_address[0]

    # ---------- routes ----------
    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == '/api/feedback/ping':
            return self._send(200, {'ok': True, 'service': 'feedback', 'ts': int(time.time())})
        if u.path == '/api/feedback/list':
            token = (q.get('token') or [''])[0]
            if not _valid(token):
                return self._send(401, {'ok': False, 'error': '未登录或已过期'})
            with _lock:
                items = _read()
            return self._send(200, {'ok': True, 'items': items, 'total': len(items)})
        if u.path == '/api/feedback/stats':
            with _lock:
                items = _read()
            return self._send(200, {'ok': True, 'total': len(items)})
        self._send(404, {'ok': False, 'error': 'not found'})

    def do_POST(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        data = self._body()

        if u.path == '/api/feedback/submit':
            kind = data.get('type', 'suggestion')
            if kind not in ('suggestion', 'wish'):
                kind = 'suggestion'
            content = str(data.get('content', '')).strip()
            contact = str(data.get('contact', '')).strip()[:CONTACT_MAX]
            if len(content) < 2:
                return self._send(400, {'ok': False, 'error': '内容太短，至少 2 个字'})
            if len(content) > CONTENT_MAX:
                return self._send(400, {'ok': False, 'error': '内容太长，请控制在 %d 字以内' % CONTENT_MAX})
            item = {
                'id': uuid.uuid4().hex,
                'type': kind,
                'content': content,
                'contact': contact,
                'ip': self._client_ip(),
                'ua': self.headers.get('User-Agent', '')[:200],
                'ts': int(time.time()),
                'time': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime()),
                'status': 'new',  # new / sent
            }
            with _lock:
                items = _read()
                items.insert(0, item)
                if len(items) > MAX_ITEMS:
                    items = items[:MAX_ITEMS]
                _write(items)
            return self._send(200, {'ok': True, 'message': '已收到，感谢你的反馈！'})

        if u.path == '/api/feedback/login':
            pwd = str(data.get('password', ''))
            if pwd and pwd == ADMIN_PASSWORD:
                return self._send(200, {'ok': True, 'token': _new_token()})
            return self._send(401, {'ok': False, 'error': '密码错误'})

        if u.path == '/api/feedback/delete':
            token = (q.get('token') or [''])[0] or str(data.get('token', ''))
            if not _valid(token):
                return self._send(401, {'ok': False, 'error': '未登录或已过期'})
            fid = str(data.get('id', ''))
            with _lock:
                items = _read()
                items = [x for x in items if x.get('id') != fid]
                _write(items)
            return self._send(200, {'ok': True})

        if u.path == '/api/feedback/clear':
            token = (q.get('token') or [''])[0] or str(data.get('token', ''))
            if not _valid(token):
                return self._send(401, {'ok': False, 'error': '未登录或已过期'})
            with _lock:
                _write([])
            return self._send(200, {'ok': True})

        self._send(404, {'ok': False, 'error': 'not found'})


def main():
    if not os.path.isdir(DATA_DIR):
        os.makedirs(DATA_DIR)
    server = HTTPServer(('127.0.0.1', 8899), Handler)
    print('feedback server listening on 127.0.0.1:8899')
    server.serve_forever()


if __name__ == '__main__':
    main()
