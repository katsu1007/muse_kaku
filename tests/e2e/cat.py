from playwright.sync_api import sync_playwright
import json
import os
SAMPLE = os.environ.get('KAKU_SAMPLE', os.path.expanduser('~/workspace/kaku/samples/sample5_toilet2.jww'))
os.makedirs('tests/e2e/shots', exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('KAKU_CHROME', '/opt/meta-chromium/chrome'), args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1100, 'height': 800})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(1000)
    pg.set_input_files('#startFile', SAMPLE); pg.wait_for_timeout(6000)
    pid = pg.evaluate("async()=>{const a=await import('./js/app.js');return a.state.projects[0].id}")
    pg.goto(f'http://localhost:8765/#/p/{pid}/2'); pg.wait_for_timeout(300)
    pg.wait_for_selector('#dwgFaces button', state='attached', timeout=60000); pg.wait_for_timeout(2000)
    pg.click('[data-act=selRest]'); pg.wait_for_timeout(200); pg.click('[data-act=mkEach]'); pg.wait_for_timeout(600)
    # 部屋を作ると最初の部屋の仕上げモーダルが開くことがある。開いていなければ部屋のボタンから開く
    if pg.locator('.modal [data-slot="wF"]').count() == 0:
        rid = pg.evaluate("async()=>{const a=await import('./js/app.js');return a.state.projects[0].rooms[0].id}")
        pg.evaluate(f"document.querySelector('[data-room=\"{rid}\"] [data-act=roomFin]').click()"); pg.wait_for_timeout(500)
    # 壁の仕上げ＝クロスにして、品番カタログで SP25 を検索
    pg.select_option('[data-slot=wF]', 'wl-cloth'); pg.wait_for_timeout(300)
    pg.fill('[data-codebox="wF"] [data-cat-q]', 'SP25'); pg.wait_for_timeout(600)
    pg.screenshot(path='tests/e2e/shots/cat1_search.png')
    pg.click('[data-codebox="wF"] [data-cat-pick="SP2501"]'); pg.wait_for_timeout(400)
    # 床の仕上げを選んで、品番カタログで GA4001 を検索して選ぶ
    pg.select_option('[data-slot=fF]', index=1); pg.wait_for_timeout(300)
    pg.fill('[data-codebox="fF"] [data-cat-q]', 'GA4001'); pg.wait_for_timeout(600)
    pg.click('[data-codebox="fF"] [data-cat-pick="GA4001"]'); pg.wait_for_timeout(400)
    pg.screenshot(path='tests/e2e/shots/cat2_picked.png')
    pg.click('.modal [data-ok]'); pg.wait_for_timeout(500)
    lines = pg.evaluate("""async()=>{const a=await import('./js/app.js');const p=a.state.projects[0];
      return p.lines.filter(l=>l.code).map(l=>({name:l.name,code:l.code,tint:l.tint||''}))}""")
    print('lines with code:', json.dumps(lines, ensure_ascii=False))
    old = pg.evaluate("""async()=>{const a=await import('./js/app.js');const v=await import('./js/view3d.js');const p=a.state.projects[0];
      const o=v.toOld(p);return o.cur.rooms.filter(r=>r.tints).map(r=>({name:r.name,tints:r.tints,codes:r.codes}))}""")
    print('3d rooms with tints:', json.dumps(old, ensure_ascii=False))
    pg.click('[data-act=open3d]'); pg.wait_for_timeout(800)
    # 図が複数ある図面では「どの図を3Dにするか」の選択が出るので、最初の図を選ぶ
    if pg.locator('[data-sh3="0"]').count():
        pg.click('[data-sh3="0"]')
    fr = None
    for _ in range(30):
        pg.wait_for_timeout(1000)
        cand = [f for f in pg.frames if 'view3d' in f.url]
        if cand:
            fr = cand[0]; break
    print('frames:', [f.url for f in pg.frames])
    assert fr, '3Dのフレームが開かなかった'
    # 「表示」パネルを開いてから「仕上げで色分け」に切り替える
    fr.evaluate("()=>{document.querySelector('.k3bar [data-k=\"pan\"]').click()}")
    pg.wait_for_timeout(800)
    fr.evaluate("()=>{document.querySelector('[data-k=\"C:fin\"]').click()}")
    pg.wait_for_timeout(2500)
    chips = fr.evaluate("()=>[...document.querySelectorAll('.k3chip')].map(e=>e.textContent)")
    print('fin chips:', chips)
    pg.screenshot(path='tests/e2e/shots/cat3_3d.png', animations='disabled', timeout=60000)
    print(errs or 'no errors')
    b.close()
