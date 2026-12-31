"""Run with the Pillow version in requirements-local-sam3.txt, no weights needed."""
from unittest.mock import patch
from uuid import uuid4
import json
import threading
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from io import BytesIO
from PIL import Image
import server
from server import supported_photo


def check_still_formats():
    def check(fmt, frames, expected):
        output = BytesIO()
        options = dict(save_all=True, append_images=frames[1:]) if len(frames) > 1 else {}
        frames[0].save(output, format=fmt, **options)
        with Image.open(BytesIO(output.getvalue())) as img:
            assert img.format == fmt and supported_photo(img) == expected
            if fmt == 'MPO':
                assert img.n_frames == 2 and img.tell() == 0
                assert img.size == frames[0].size
                img.seek(1)
                assert not supported_photo(img)

    first = Image.new('RGB', (16, 16), 'white')
    second = Image.new('RGB', first.size, 'black')
    for fmt in ('JPEG', 'PNG', 'WEBP'):
        check(fmt, [first], True)
    check('MPO', [first, second], True)
    for fmt in ('PNG', 'WEBP', 'GIF'):
        check(fmt, [first, second], False)


check_still_formats()

def check_recovery():
    job = '1234567890123-' + str(uuid4())
    headers = {'X-BuildingScore-Job': job}
    pending = threading.Event()
    release = threading.Event()

    def offline_model(handler, length, *args):
        assert handler.rfile.read(length) == b'fixture'
        pending.set()
        assert release.wait(5)
        handler.reply(200, {'building': {'components': []}})

    with server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler) as site, \
            patch.object(server, 'model_ready', return_value=True), \
            patch.object(server.Handler, 'handle_analysis', offline_model):
        def request(path, headers=headers, data=None):
            url = f'http://127.0.0.1:{site.server_port}' + path
            try:
                with urlopen(Request(url, data=data, headers=headers), timeout=6) as reply:
                    return reply.status, json.load(reply)
            except HTTPError as error:
                return error.code, json.load(error)

        worker = threading.Thread(target=site.serve_forever, daemon=True)
        worker.start()
        try:
            path = '/api/jobs/' + job
            assert request(path)[0] == 404
            assert request(path, {})[0] == 403
            assert request(path, {**headers, 'Origin': 'https://example.org'})[0] == 403
            submission = []
            upload = threading.Thread(target=lambda: submission.append(request('/api/analyze', data=b'fixture')))
            upload.start()
            assert pending.wait(4)
            assert request(path) == (202, {'jobId': job})
            release.set()
            upload.join(6)
            assert request(path) == submission[0] == (200, {'building': {'components': []}})
            assert request('/api/analyze', data=b'fixture')[0] == 409
            with patch.object(server.time, 'monotonic', return_value=server.time.monotonic()+121):
                assert server.recent_reply(job) is None
        finally:
            release.set()
            site.shutdown()
            worker.join()


check_recovery()
print("PASS stills, primary MPF frame, animation rejection, same-task lookup and expiry")
