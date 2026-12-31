"""Run the extracted launcher, upload fresh image bytes, and verify browser sound."""
import argparse
import hashlib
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

# Derived from the original SAM 3 trial on these same encoded inputs.
# Counts are validation criteria only and never enter the recognition process.
PHOTOS = {
    "temple": (29, {"roof", "staircase", "column", "stone balustrade"}, 11),
    "temple-mpo": (20, {"roof", "staircase", "stone balustrade"}, 5),
    "temple-full": (32, {"roof", "staircase", "column", "stone balustrade", "door"}, 7),
    "colosseum": (28, {"column", "window", "curved facade"}, 3),
    "fallingwater": (12, {"stone wall", "glass facade", "balcony"}, 3),
}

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


def launcher_command(package):
    assert not (package / "Start-BuildingScore-SAM3.command").exists()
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


def prepare_photos(source, directory, stamp=None):
    directory.mkdir(parents=True, exist_ok=True)
    metadata = PngInfo()
    if stamp is not None:
        metadata.add_text("BuildingScore upload test", str(stamp))
    for name in PHOTOS:
        asset = name.removesuffix("-full").removesuffix("-mpo")
        with Image.open(source / "BuildingScore_v03/assets" / (asset + ".jpg")) as image:
            photo = image.convert("RGB")
            if name == "temple-mpo":
                # A differently sized second frame catches accidental frame selection.
                photo.save(directory / "temple-mpo.jpg", format="MPO", save_all=True,
                           append_images=[Image.new("RGB", (32, 32))], quality=94,
                           comment=str(stamp or "mpf"))
                continue
            if name == asset:
                photo = photo.resize((960, round(960 * image.height / image.width)))
            photo.save(directory / (name + ".png"), pnginfo=metadata)


def upload_piece(page, photo, backend, minimum, expected, minimum_peak, record):
    name = photo.stem
    page.evaluate("delete window.analysisResults['/api/analyze']")
    page.locator("#photo").set_input_files(photo)
    reply = page.wait_for_function("()=>window.analysisResults['/api/analyze']", timeout=620_000).json_value()
    assert reply["ok"], reply["data"]
    result = reply["data"]
    building = result["building"]
    parts = building["components"]
    assert not result["cached"] and not result.get("reference", {}).get("exact")
    assert building["analysis"]["backend"] == backend
    assert len(parts) >= minimum, (name, len(parts), result["report"])
    if name == "temple":
        assert sum(p["semanticLabel"] == "stone balustrade" for p in parts) >= 17
    assert building["analysis"]["encoderEdge"] == 1008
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
    assert peak >= minimum_peak, (name, peak)
    page.locator("#perform").click()
    page.wait_for_function("()=>+document.querySelector('#listenSeek').value>.4 && window.scoreLevel?.()>.00001",
                           timeout=15_000)
    frame = page.locator("#view").evaluate("canvas=>canvas.toDataURL()")
    page.wait_for_function("prior=>document.querySelector('#view').toDataURL()!==prior", arg=frame,
                           timeout=10_000)
    page.locator("#perform").click()
    print(f"{name}: {len(parts)} components, {peak} simultaneous tracks, "
          f"{building['analysis']['seconds']:.1f}s inference, audible playback and moving canvas", flush=True)
    if record:
        with page.expect_download() as download:
            page.locator("#events").evaluate("button=>button.click()")
        score = json.loads(Path(download.value.path()).read_text(encoding="utf-8"))
        return {
            "photoSha256": hashlib.sha256(photo.read_bytes()).hexdigest(),
            "imageId": building["imageId"],
            "analysis": building["analysis"],
            "reference": result.get("reference"),
            "components": parts,
            "peak": peak,
            "score": score,
        }


def verify_browser(url, photos, backend, browser_channel, record):
    from playwright.sync_api import sync_playwright

    start = time.monotonic()
    results = {}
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
        minima = PHOTOS["temple"]
        results["temple"] = upload_piece(page, photos / "temple.png", backend, *minima, record)
        results["temple-mpo"] = upload_piece(page, photos / "temple-mpo.jpg", backend,
                                             *PHOTOS["temple-mpo"], record)
        page.locator("#proMode").click()
        page.locator("#prompts").fill("roof,column,window")
        assert float(page.locator("#threshold").input_value()) == .5
        page.locator("#segment").click()
        manual = page.wait_for_function("()=>window.analysisResults['/api/segment']", timeout=620_000).json_value()
        assert manual["ok"], manual["data"]
        assert manual["data"]["building"]["components"], "Manual prompt returned no masks"
        assert manual["data"]["building"]["analysis"]["backend"] == backend
        page.locator("#listenMode").click()
        for name in ("temple-full", "colosseum", "fallingwater"):
            results[name] = upload_piece(page, photos / (name + ".png"), backend, *PHOTOS[name], record)
        assert not errors and not external, (errors, external)
        browser.close()
    print(f"Fresh upload and prompt refinement completed in {time.monotonic() - start:.1f}s", flush=True)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--backend", default="sam3-torch", choices=["sam3-torch"])
    parser.add_argument("--browser", default="chrome")
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--photos", type=Path, help="Use identical photo fixtures on both platforms.")
    parser.add_argument("--report", type=Path, help="Save detected components and the exported score.")
    args = parser.parse_args()
    package = args.package.resolve()
    command = launcher_command(package)
    if args.install:
        subprocess.run(command + ["--prepare"], cwd=package, check=True, timeout=1200)
    env = dict(os.environ, UV_OFFLINE="1", HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", PYTHONUTF8="1")
    with tempfile.TemporaryDirectory(prefix="buildingscore-launch-") as tmp:
        directory = Path(tmp)
        log = directory / "server.log"
        photos = args.photos or directory
        if args.photos is None:
            prepare_photos(package, photos, time.time_ns())
        with log.open("wb") as output:
            process = subprocess.Popen(
                command + ["--no-browser"], cwd=package, env=env, stdin=subprocess.DEVNULL,
                stdout=output, stderr=subprocess.STDOUT,
                start_new_session=os.name != "nt",
            )
            try:
                url = wait_for_server(process, log, args.backend)
                results = verify_browser(url, photos, args.backend, args.browser, args.report is not None)
                if args.report:
                    args.report.write_text(json.dumps(results, ensure_ascii=False), encoding="utf-8")
            except Exception:
                print(log.read_text(encoding="utf-8", errors="replace"), flush=True)
                raise
            finally:
                stop(process)


if __name__ == "__main__":
    main()
