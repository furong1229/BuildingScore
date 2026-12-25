"""Package browser-rendered library cards from the local BuildingScore service."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
assets = root / 'BuildingScore_v03' / 'assets'
script = (root / 'tools' / 'render_cards.js').read_text()
with sync_playwright() as playwright:
    chrome = os.getenv('CHROME_PATH') or '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    browser = playwright.chromium.launch(executable_path=chrome)
    page = browser.new_page()
    page.goto('http://127.0.0.1:8000/?mode=listen')
    cards = page.evaluate(script)
    browser.close()
expected = {item['id'] for item in json.loads((assets / 'library-097.json').read_text())}
assert set(cards) == expected
path = assets / 'cards-097.json'
path.write_text(json.dumps(cards, separators=(',', ':')))
print(f'{len(cards)} cards, {path.stat().st_size} bytes')
