"""Verify actual playback from the library and compare orchestration in a silent Chrome sink."""
import json
import os
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000/'
assets = Path(__file__).parent / 'assets'
works = json.loads((assets/'library-0911.json').read_text())
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME_PATH') or '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    p = browser.new_page(viewport={'width':1280,'height':800}, reduced_motion='reduce')
    errors = []
    p.on('pageerror',lambda err: errors.append(str(err)))
    p.add_init_script("""const BaseAudio=window.AudioContext;
    window.AudioContext=class extends BaseAudio{
      constructor(o){ super({...o,sinkId:{type:'none'}}) }
      createDynamicsCompressor(){
        const cmp=super.createDynamicsCompressor();
        const analyser=this.createAnalyser(); cmp.connect(analyser);
        window.level=()=>{
          const samples=new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          return Math.sqrt(samples.reduce((a,v)=>a+v*v,0)/samples.length);
        };
        return cmp;
      }
    }""")
    p.goto(base+'?mode=listen')
    p.wait_for_selector('#perform:enabled',timeout=45000)
    expect(p.locator('#workTitle')).to_have_text('天坛·祈年殿')
    expect(p.locator('#architecture')).to_have_text('明清坛庙建筑')
    expect(p.locator('#count')).to_have_text('40 个演奏构件')
    expect(p.locator('#shelf button')).to_have_count(len(works))
    p.wait_for_function("""()=>[...document.querySelectorAll('#shelf img')].every(img=>
        img.getAttribute('src')?.startsWith('data:image/webp;base64,'))""",timeout=45000)
    expect(p.locator('[data-id="hohhot"] b')).to_have_text('呼和浩特五塔寺')
    p.fill('#listenSeek','16.5')
    direct=['中国传统','西方古典','阿拉伯传统','印度古典','美式爵士','现代','城市流行 City Pop','国风电子','Lo-fi 嘻哈','当代极简','氛围电子','中性对照']
    for selector in ('#style','#instrumentation'):
        assert p.locator(selector+' option').all_text_contents()==direct
    p.click('#listenCompare')
    expect(p.locator('#soundChooser')).to_be_visible()
    assert p.locator('#presetList>.preset').count()==12
    assert p.locator('#familyTabs').count()==0
    for key,label in zip(p.locator('#instrumentation option').evaluate_all('opts=>opts.map(x=>x.value)'),direct):
        row=p.locator('.preset[data-key="'+key+'"]')
        expect(row.locator('strong')).to_contain_text(label)
    assert p.locator('#extraStyles').count()==0
    keys = p.locator('.audition').evaluate_all('bs=>bs.map(b=>b.dataset.sound)')
    assert keys==p.locator('#instrumentation option').evaluate_all('opts=>opts.map(x=>x.value)')
    for index,key in enumerate(keys):
        button=p.locator('[data-sound="'+key+'"]')
        button.click()
        expect(p.locator('#comparisonStatus')).to_contain_text('正在试听',timeout=15000)
        p.wait_for_function("window.level?.()>.0004", timeout=4500)
        value=p.evaluate("window.level()")
        assert abs(float(p.input_value('#listenSeek'))-16.5)<.02
        assert p.input_value('#style')=='china'
        assert p.locator('.audition[aria-pressed=true]').count()==1
        print(key,'RMS',round(value,5),flush=True)
        if not index:
            expect(button).to_have_attribute('aria-pressed','false',timeout=6800)
            p.wait_for_timeout(160)
            assert p.evaluate('window.level()')<.0001
    p.keyboard.press('Escape')
    assert p.input_value('#style')=='china'
    assert p.inner_text('#act')=='已暂停'
    p.click('#perform')
    expect(p.locator('#act')).to_have_text('演奏中',timeout=12000)
    p.wait_for_timeout(600)
    p.click('#listenCompare')
    at=float(p.input_value('#listenSeek'))
    p.click('[data-sound=guofeng]')
    p.wait_for_function("window.level?.()>.001",timeout=4500)
    p.click('#useSound')
    expect(p.locator('#act')).to_have_text('演奏中',timeout=10000)
    assert 0<=float(p.input_value('#listenSeek'))-at<1
    expect(p.locator('#instrumentation option:checked')).to_have_text('国风电子')
    p.click('#perform')
    p.click('#listenPosition summary')
    expect(p.locator('.trackRow')).to_have_count(40)
    with p.expect_download() as grab:
        p.click('#proMode')
        p.click('#events')
    output=json.loads(grab.value.path().read_text())
    assert output['style']=='guofeng'
    assert {'古筝','曲笛','电子鼓组'} <= {n['timbre']['instrument'] for n in output['events']}
    p.click('#compareStyles')
    assert p.locator('.preset').count()==12
    p.click('#cancelSound')
    p.click('#listenMode')
    p.click('#listenPosition summary')
    for area in ('中国','亚洲','欧洲','非洲','北美洲','南美洲','大洋洲','南极洲','全部'):
        p.locator('#regions button').get_by_text(area,exact=True).click()
        visible=p.locator('#shelf button').evaluate_all('bs=>bs.map(b=>b.dataset.id)')
        expected=[w['id'] for w in works if area=='全部' or (area=='中国' and w['province']) or w['region']==area]
        assert visible==expected and visible,area
        if area=='中国':
            assert p.locator('#province option').count()==35
            for place in sorted({w['province'] for w in works if w['province']}):
                p.select_option('#province',place)
                expect(p.locator('#shelf button')).to_have_count(sum(w['province']==place for w in works))
    p.fill('#findPiece','三角星不存在')
    expect(p.locator('#emptyShelf')).to_be_visible()
    p.click('#resetShelf')
    p.fill('#findPiece','埃菲尔')
    expect(p.locator('#shelf button')).to_have_count(1)
    for key,label in zip(keys,direct):
        p.fill('#findPiece',label)
        count=p.locator('#shelf button').evaluate_all('bs=>bs.map(b=>b.dataset.id)')
        # Search also matches architectural descriptions such as modernism.
        assert {w['id'] for w in works if w['style']==key}<=set(count),label
    for old in ('江南丝竹','室内弦乐','钟磬合奏','陶笛与木鼓'):
        p.fill('#findPiece',old)
        expect(p.locator('#shelf button')).to_have_count(0)
    p.fill('#findPiece','')
    p.click('#galleryToggle')
    expect(p.locator('#shelf')).to_have_class('gridView')
    p.click('#galleryToggle')
    for item in works:
        ref=item['id']
        p.locator('#shelf [data-id="'+ref+'"]').click()
        expect(p.locator('#workTitle')).to_have_text(item['name'],timeout=30000)
        expect(p.locator('#architecture')).to_have_text(item['architecture'])
        expect(p.locator('#perform')).to_be_enabled(timeout=15000)
        assert p.input_value('#style')==p.input_value('#instrumentation')==item['style']
        assert item['style'] in keys and item['style']!='neutral'
        for selector in ('#instrumentation','#style'):
            assert p.locator(selector+' option').all_text_contents()==direct
            assert p.locator(selector+' option:checked').inner_text()==direct[keys.index(item['style'])]
        if ref in ('tsinghua','suzhou','tulou','forbidden','guggenheim'):
            p.click('#listenCompare')
            assert p.locator('.preset').count()==12
            assert p.locator('.preset input:checked').input_value()==item['style']
            expect(p.locator('.preset[data-key="'+item['style']+'"] strong small')).to_have_text('默认')
            p.click('#cancelSound')
        expected=len(json.loads((assets.parent / item.get('score','assets/'+ref+'.json')).read_text())['components'])
        expect(p.locator('#count')).to_have_text(str(expected)+' 个演奏构件')
        p.fill('#listenSeek','12')
        p.click('#perform')
        expect(p.locator('#act')).to_have_text('演奏中',timeout=10000)
        p.wait_for_function('window.level?.()>.0002',timeout=6000)
        p.click('#perform')
        print('played',ref,expected,flush=True)
    assert not errors,errors
    print('PASS same-passage previews, selection, resume, export, regional filters, all works with live signal')
    browser.close()
