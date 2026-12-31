"""Local-only UI + optional segmentation service. No model required for static playback."""
import argparse
import hashlib
import importlib.util
import io
import json
import os
import re
import time
import subprocess
import sys
import tempfile
import threading
import webbrowser
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from local_models import ANALYSIS_REVISION, BACKEND, SAM3_MODEL, data_path, model_path

ROOT=Path(__file__).resolve().parent
LOCK=threading.Lock()
MODEL_ROOT = model_path()
CACHE = data_path() / 'segmentation'
os.environ.setdefault('HF_HOME', str(data_path() / 'huggingface'))
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
MAX_UPLOAD = 20 * 1024 * 1024
MAX_PIXELS = 25_000_000


def supported_photo(photo):
    # JPEG/MPF phone photos may carry a second image (e.g. depth or HDR).
    # The browser and the model both use the primary JPEG. Do not expand
    # additional images, or treat animation frames as static uploads.
    if photo.format == 'MPO':
        return photo.tell() == 0
    return photo.format in {'JPEG', 'PNG', 'WEBP'} and getattr(photo, 'n_frames', 1) == 1


# A desktop POST normally returns its result directly. If the response is
# interrupted, the same browser can read it again without resending the image.
# Keep only two recent replies in memory. No raw photo or token goes to disk.
RECENT = {}
RECENT_LOCK = threading.Lock()
JOB_ID = re.compile(r"[0-9]{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")


def recent_reply(key, update=None):
    with RECENT_LOCK:
        now = time.monotonic()
        for old in list(RECENT):
            if RECENT[old][0] <= now:
                del RECENT[old]
        if update:
            if key not in RECENT and len(RECENT) >= 2:
                del RECENT[next(iter(RECENT))]
            # Allow for the inference timeout while pending. Completed results
            # are readable for two minutes after the original request ends.
            RECENT[key] = (now + (720 if update[0] == 202 else 120), update)
        return RECENT.get(key, (0, None))[1]


def dependencies_installed():
    modules = ('torch', 'safetensors', 'cv2', 'numpy', 'PIL', 'ftfy', 'regex')
    return all(importlib.util.find_spec(name) is not None for name in modules)


def model_ready():
    return dependencies_installed() and SAM3_MODEL.ready(MODEL_ROOT)


def analysis_command(auto, prompts, threshold):
    checkpoint = SAM3_MODEL.folder(MODEL_ROOT) / 'model.safetensors'
    args = ['--checkpoint', str(checkpoint)]
    if not auto:
        args += ['--threshold', str(threshold), '--prompts', *prompts]
    stat = checkpoint.stat()
    cache_version = json.dumps([BACKEND, ANALYSIS_REVISION, SAM3_MODEL.revision,
                                stat.st_size, stat.st_mtime_ns, auto, prompts, threshold]).encode()
    return 'building_analysis.py', args, cache_version, 600


class Handler(SimpleHTTPRequestHandler):
    # Windows MIME registrations vary by machine. ES modules must have a JS MIME type.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.mjs': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.webp': 'image/webp',
        '.woff2': 'font/woff2',
    }

    def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
    def end_headers(self):
        # Editable local modules must be revalidated together with the page.
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def reply(self,status,payload):
        if getattr(self, 'job', None):
            recent_reply(self.job, (status, payload))
            self.job = None
        data=json.dumps(payload,ensure_ascii=False).encode('utf-8');self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith('/api/jobs/'):
            key = path.removeprefix('/api/jobs/')
            host = self.headers.get('Host', '')
            if (host.split(':')[0] not in {'127.0.0.1', 'localhost'}
                    or self.headers.get('Origin') not in (None, f'http://{host}')
                    or not JOB_ID.fullmatch(key) or self.headers.get('X-BuildingScore-Job') != key):
                return self.reply(403, {'error': '无法读取此任务'})
            result = recent_reply(key)
            if not result:
                return self.reply(404, {'error': '未找到这次识别任务。请检查启动窗口后重新上传。'})
            return self.reply(*result)
        if path=='/api/health':
            return self.reply(200, {
                'backend': BACKEND, 'installed': dependencies_installed(),
                'modelReady': model_ready(), 'busy': LOCK.locked(), 'recoverResults': True,
            })
        return super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        auto = url.path == '/api/analyze'
        if not auto and url.path != '/api/segment':
            return self.reply(404, {'error': 'unknown endpoint'})
        host = self.headers.get('Host')
        if not host or host.split(':')[0] not in {'127.0.0.1', 'localhost'}:
            return self.reply(403, {'error': '仅接受本机访问'})
        if self.headers.get('Origin') not in (None, f'http://{host}'):
            return self.reply(403, {'error': 'cross-origin request rejected'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.reply(400, {'error': '无法读取上传文件大小'})
        if not 0 < length <= MAX_UPLOAD:
            return self.reply(413, {'error': '请选择一张 20 MB 以内的照片'})

        prompts = []
        threshold = None
        if not auto:
            query = parse_qs(url.query, keep_blank_values=True)
            prompts = [p.strip() for p in query.get('prompts', ['roof,column,window'])[0].split(',') if p.strip()]
            try:
                threshold = float(query.get('threshold', ['.5'])[0])
                if not .05 <= threshold <= .95:
                    raise ValueError()
            except ValueError:
                return self.reply(400, {'error': '置信度阈值应在 0.05–0.95 之间'})
            if not prompts or len(prompts) > 12 or any(len(p) > 80 for p in prompts):
                return self.reply(400, {'error': '请输入 1–12 个有效提示词'})
            if any(p.startswith('-') for p in prompts):
                return self.reply(400, {'error': '提示词应为构件名称'})

        if not model_ready():
            return self.reply(503, {'error': '本机识别环境或模型尚未就绪。请双击启动器完成首次安装，也可手工标注。'})

        if not LOCK.acquire(blocking=False):
            return self.reply(409, {'error': '本机正在识别另一张照片，请稍后重试'})
        try:
            key = self.headers.get('X-BuildingScore-Job', '')
            if JOB_ID.fullmatch(key):
                if recent_reply(key):
                    return self.reply(409, {'error': '重复的识别任务'})
                self.job = key
                recent_reply(key, (202, {'jobId': key}))
            self.handle_analysis(length, auto, prompts, threshold)
        except subprocess.TimeoutExpired:
            self.reply(504, {'error': '本次识别超时。可换一张较清晰的照片或手工标注。'})
        except (BrokenPipeError, ConnectionResetError):
            if getattr(self, 'job', None):
                recent_reply(self.job, (400, {'error': '照片上传中断，请重新上传。'}))
        except Exception as error:
            self.log_error('Analysis failed: %s', error)
            self.reply(500, {'error': '本地识别未完成，请重试或查看启动窗口。'})
        finally:
            LOCK.release()

    def send_analysis(self, payload, body):
        # Cache entries from earlier releases contain only the segmentation.
        # Resolve the reference on both paths, without changing mask provenance.
        if payload['building'].get('components'):
            try:
                from photo_reference import match_photo
                ref = match_photo(body)
                if ref:
                    payload = {**payload, 'reference': ref}
            except Exception as error:
                self.log_error('Atlas unavailable, using component layout: %s', type(error).__name__)
        return self.reply(200, payload)

    def handle_analysis(self, length, auto, prompts, threshold):
        self.connection.settimeout(15)
        try:
            body = self.rfile.read(length)
        except TimeoutError:
            return self.reply(408, {'error': '照片上传超时，请重试'})
        if len(body) != length:
            return self.reply(400, {'error': '照片上传不完整，请重试'})

        from PIL import Image, UnidentifiedImageError
        try:
            with Image.open(io.BytesIO(body)) as photo:
                if photo.width * photo.height > MAX_PIXELS:
                    return self.reply(413, {'error': '照片最多支持 2500 万像素'})
                if auto and not supported_photo(photo):
                    return self.reply(415, {'error': '请上传静态 JPG、PNG 或 WebP 照片。动图请先导出单帧。'})
                photo.load()
        except Image.DecompressionBombError:
            return self.reply(413, {'error': '照片最多支持 2500 万像素'})
        except (UnidentifiedImageError, OSError, ValueError):
            return self.reply(400, {'error': '无法读取照片，请尝试其他 JPG、PNG 或 WebP 文件'})

        adapter, arguments, cache_version, timeout = analysis_command(auto, prompts, threshold)
        cache_key = hashlib.sha256(body + cache_version).hexdigest()
        CACHE.mkdir(parents=True, exist_ok=True)
        cached = CACHE/(cache_key+'.json')
        if cached.is_file():
            payload = json.loads(cached.read_text(encoding='utf-8'))
            return self.send_analysis({**payload, 'cached': True}, body)

        with tempfile.TemporaryDirectory(prefix='buildingscore-') as directory:
            tmp = Path(directory)
            (tmp/'upload').write_bytes(body)
            out = tmp/'out'
            command = [sys.executable, str(ROOT/adapter), str(tmp/'upload'), '--out', str(out), *arguments]
            result = subprocess.run(command, capture_output=True, encoding='utf-8', errors='replace', timeout=timeout)
            if result.returncode:
                self.log_error('Model exited %s: %s', result.returncode, result.stderr[-1600:])
                return self.reply(503, {'error': '本地模型未能完成识别，请重试或查看启动窗口。'})
            payload = {
                'building': json.loads((out/'building.json').read_text()),
                'report': json.loads((out/'report.json').read_text()),
                'cached': False,
            }
            with tempfile.NamedTemporaryFile(mode='w', dir=CACHE, delete=False, encoding='utf-8') as output:
                json.dump(payload, output, ensure_ascii=False)
            Path(output.name).replace(cached)
            return self.send_analysis(payload, body)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--open-browser', action='store_true')
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        url = f'http://127.0.0.1:{server.server_port}/?mode=listen'
        print(f'BuildingScore: {url}', flush=True)
        if args.open_browser:
            webbrowser.open(url, new=2)
        print('保持此窗口开启。退出请按 Ctrl+C。', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
