"""Run the extracted launcher, upload fresh image bytes, and verify browser sound."""
import argparse
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import time
from urllib.request import urlopen

from PIL import Image
from PIL.PngImagePlugin import PngInfo
from playwright.sync_api import sync_playwright

AUDIO_PROBE = """
const originalFetch = window.fetch;
window.analysisResults = {};
window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const path = new URL(response.url).pathname;
    if (path === "/api/analyze" || path === "/api/segment") {
        window.analysisResults[path] = {ok: response.ok, data: await response.clone().json()};
    }
    return response;
};
const Audio = window.AudioContext;
window.AudioContext = class extends Audio {
    constructor(options) { super({...options, sinkId: {type: 'none'}}); }
    createDynamicsCompressor() {
        const node = super.createDynamicsCompressor();
        const meter = this.createAnalyser();
        node.connect(meter);
        window.scoreLevel = () => {
            const data = new Float32Array(meter.fftSize);
            meter.getFloatTimeDomainData(data);
            return Math.sqrt(data.reduce((total, v) => total + v*v, 0) / data.length);
        };
        return node;
    }
};
"""


def launcher_command():
    if os.name == "nt":
        return ["cmd.exe", "/d", "/c", "Start-BuildingScore.cmd"]
    return ["./Start-BuildingScore.command"]


def stop(process):
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
    else:
        os.killpg(process.pid, signal.SIGTERM)
    process.wait(timeout=15)


def wait_for_server(process, log, backend):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        output = log.read_text(encoding="utf-8", errors="replace")
        if process.poll() is not None:
            raise RuntimeError(f"Launcher exited {process.returncode}\n{output}")
        location = re.search(r"^BuildingScore: (http://127\.0\.0\.1:\d+)", output, re.MULTILINE)
        if location:
            url = location.group(1)
            with urlopen(url + "/api/health", timeout=4) as request:
                health = json.load(request)
            assert health["modelReady"] and health["backend"] == backend, health
            with urlopen(url + "/app.mjs", timeout=4) as module:
                assert module.headers.get_content_type() == "text/javascript", module.headers["Content-Type"]
                module.read()
            return url
        time.sleep(.25)
    raise RuntimeError(f"Launcher did not open the local server\n{output}")


def upload_piece(page, source, directory, name, backend, minimum, expected):
    with Image.open(source / "BuildingScore_v03/assets" / (name + ".jpg")) as image:
        photo = directory / (name + "-upload.png")
        metadata = PngInfo()
        metadata.add_text("BuildingScore upload test", str(time.time_ns()))
        image.convert("RGB").resize((960, round(960 * image.height / image.width))).save(photo, pnginfo=metadata)
    page.evaluate("delete window.analysisResults['/api/analyze']")
    page.locator("#photo").set_input_files(photo)
    reply = page.wait_for_function("()=>window.analysisResults['/api/analyze']", timeout=320_000).json_value()
    assert reply["ok"], reply["data"]
    result = reply["data"]
    building = result["building"]
    parts = building["components"]
    assert not result["cached"] and not result.get("reference", {}).get("exact")
    assert building["analysis"]["backend"] == backend
    assert len(parts) >= minimum, (name, len(parts), result["report"])
    types = {p["semanticLabel"] for p in parts}
    assert expected <= types, (name, types)
    assert all(p["provenance"]["backend"] == backend and len(p["polygon"]) >= 3 for p in parts)
    page.wait_for_function("n=>document.querySelector('#count').textContent.includes(n+' 个演奏构件')",
                           arg=len(parts), timeout=25_000)
    if not page.locator("#listenPosition").evaluate("element=>element.open"):
        page.locator("#listenPosition summary").click()
    page.wait_for_function("n=>document.querySelectorAll('#trackRows .lane').length===n",
                           arg=len(parts), timeout=10_000)
    lanes = page.locator("#trackRows .lane").evaluate_all("""rows=>rows.map(lane=>
        [...lane.querySelectorAll('i')].map(note=>[parseFloat(note.style.left),parseFloat(note.style.width)]))""")
    assert len(lanes) == len(parts), (name, len(parts), len(lanes))
    peak = max(sum(any(left <= i/2 < left+width for left,width in lane) for lane in lanes) for i in range(200))
    assert peak >= min(3, minimum), (name, peak)
    page.locator("#perform").click()
    page.wait_for_function("()=>+document.querySelector('#listenSeek').value>.4 && window.scoreLevel?.()>.00001",
                           timeout=15_000)
    frame = page.locator("#view").evaluate("canvas=>canvas.toDataURL()")
    page.wait_for_function("prior=>document.querySelector('#view').toDataURL()!==prior", arg=frame,
                           timeout=10_000)
    page.locator("#perform").click()
    print(f"{name}: {len(parts)} components, {peak} simultaneous tracks, "
          f"{building['analysis']['seconds']:.1f}s inference, audible playback and moving canvas", flush=True)


def verify_browser(url, source, directory, backend, browser_channel):
    start = time.monotonic()
    with sync_playwright() as automation:
        browser = automation.chromium.launch(channel=browser_channel, headless=True)
        page = browser.new_page(viewport={"width": 1420, "height": 940}, service_workers="block")
        errors, external = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: print(message.text, flush=True) if message.type == "error" else None)
        page.on("request", lambda req: external.append(req.url) if req.url.startswith("http")
                and not req.url.startswith(url + "/") else None)
        page.add_init_script(AUDIO_PROBE)
        page.goto(url + "/?mode=listen")
        page.wait_for_selector("#perform:enabled")
        cpu = backend == "grounding-dino-sam2"
        upload_piece(page, source, directory, "temple", backend, 8 if cpu else 3,
                     {"roof", "staircase"} if cpu else set())
        page.locator("#proMode").click()
        page.locator("#prompts").fill("roof,column,window")
        if backend == "grounding-dino-sam2":
            assert page.locator("#threshold").input_value() == "0.25"
        page.locator("#segment").click()
        manual = page.wait_for_function("()=>window.analysisResults['/api/segment']", timeout=620_000).json_value()
        assert manual["ok"], manual["data"]
        assert manual["data"]["building"]["components"], "Manual prompt returned no masks"
        if cpu:
            page.locator("#listenMode").click()
            upload_piece(page, source, directory, "colosseum", backend, 12, {"arch"})
            upload_piece(page, source, directory, "fallingwater", backend, 12, {"window"})
        assert not errors and not external, (errors, external)
        browser.close()
    print(f"Fresh upload and prompt refinement completed in {time.monotonic() - start:.1f}s", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--backend", required=True, choices=["sam3-mlx", "grounding-dino-sam2"])
    parser.add_argument("--browser", default="chrome")
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    package = args.package.resolve()
    command = launcher_command()
    if args.install:
        subprocess.run(command + ["--prepare"], cwd=package, check=True, timeout=1200)
    env = dict(os.environ, UV_OFFLINE="1", HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", PYTHONUTF8="1")
    with tempfile.TemporaryDirectory(prefix="buildingscore-launch-") as tmp:
        directory = Path(tmp)
        log = directory / "server.log"
        with log.open("wb") as output:
            process = subprocess.Popen(
                command + ["--no-browser"], cwd=package, env=env, stdin=subprocess.DEVNULL,
                stdout=output, stderr=subprocess.STDOUT,
                start_new_session=os.name != "nt",
            )
            try:
                url = wait_for_server(process, log, args.backend)
                verify_browser(url, package, directory, args.backend, args.browser)
            except Exception:
                print(log.read_text(encoding="utf-8", errors="replace"), flush=True)
                raise
            finally:
                stop(process)


if __name__ == "__main__":
    main()
