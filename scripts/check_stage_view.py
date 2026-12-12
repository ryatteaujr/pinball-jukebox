"""Local Edge regression. Pass the jukebox root URL as the first argument."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8766/'
out=Path('audit/2026-12-12')
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=390,height=844))
    page.set_default_timeout(90000)
    errors=[]
    page.on('pageerror',lambda ex:errors.append(str(ex)))
    page.goto(url+'?song=entertainer&t=47.79')
    wait=page.wait_for_function
    ev=page.evaluate
    wait('window.jukebox && modelStatus.hidden && jukebox.audio.element.readyState>=1')
    ev('window.a=jukebox.audio;window.cam=()=>jukebox.camera.position.toArray()')
    assert ev("a.song.id==='entertainer' && Math.abs(a.currentTime-47.79)<.05 && !window.jukeboxMotion")
    print('direct B2 ready ms',ev('performance.now()'))
    assert ev("Array.from(document.querySelectorAll('.song-slot'),b=>b.dataset.song)")==['popcorn','foggy','christmas','entertainer']
    ev('a.play();jukebox.selectIndex(1);jukebox.selectIndex(2);jukebox.selectIndex(0);a.pause();a.seek(7.7)')
    wait('window.jukeboxReady && a.element.readyState>=1 && !a.element.seeking')
    page.wait_for_timeout(500)
    assert ev("a.song.id==='popcorn' && !a.playing && !a.starting")
    original=ev('cam()')
    page.keyboard.press('v')
    page.wait_for_timeout(500)
    page.screenshot(path=out/'locked.jpg')
    ev('follow.click()')
    page.wait_for_timeout(2000)
    page.screenshot(path=out/'follow.jpg')
    ev("jukebox.setView('side');a.seek(2)")
    assert ev("follow.getAttribute('aria-pressed')==='false'")
    page.keyboard.press('v')
    page.wait_for_timeout(500)
    assert ev('cam()')==original
    ev("""window.pad={id:'Test',axes:[0,0,0,0],buttons:Array.from({length:16},()=>({pressed:false}))};
        navigator.getGamepads=()=>[window.pad];pad.buttons[8].pressed=true""")
    wait("document.body.classList.contains('stage')")
    ev('pad.buttons[8].pressed=false;pad.axes[2]=.9')
    page.wait_for_timeout(400)
    ev("window.dispatchEvent(new Event('blur'))")
    page.wait_for_timeout(250)
    frozen=ev('cam()')
    page.wait_for_timeout(300)
    assert frozen==ev('cam()') and frozen!=original
    ev("window.dispatchEvent(new Event('focus'));window.saved=pad;window.pad=null")
    wait("gamepadStatus.textContent.includes('waiting')")
    ev("window.pad=saved;pad.axes=[1,0,0,0]")
    wait("a.song.id==='foggy'")
    ev('pad.axes[0]=0;pad.buttons[1].pressed=true')
    wait('a.currentTime===0')
    ev('window.pad=null')
    print('camera, rapid switching, synthetic gamepad passed')
    for cycle in range(2):
        for i in range(4):
            ev('i=>{jukebox.selectIndex(i);a.element.defaultPlaybackRate=8;a.element.playbackRate=8;window.start=performance.now();a.play()}',i)
            wait('a.playing')
            ev('a.element.playbackRate=8')
            print(cycle,i,'start ms',ev('performance.now()-start'))
            ev("""window.framesMs=[];window.last=performance.now();
                requestAnimationFrame(function sample(t){framesMs.push(t-last);last=t;if(a.playing)requestAnimationFrame(sample)})""")
            wait('a.element.ended && !a.playing',timeout=190000)
            if i in [0,2]:page.wait_for_timeout(2600)
            print('end',ev('[a.currentTime,jukebox.renderer.info.memory,framesMs.length,Math.round(framesMs.reduce((a,b)=>a+b,0)/framesMs.length)]'))
            if i==2:page.screenshot(path=out/'dogs-end.jpg')
    page.goto(url+'credits.html')
    page.locator('[data-mode=model]').click()
    wait("document.querySelector('audio').currentTime>0")
    print('credits live passed',errors)
    assert not errors
    browser.close()
