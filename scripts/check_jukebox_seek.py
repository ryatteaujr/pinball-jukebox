"""Exercise the live jukebox timeline with a separate headless browser."""
import os
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8766/'
with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1000,'height':780},device_scale_factor=.70)
    page.set_default_timeout(15000)
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto(url,wait_until='domcontentloaded')
    page.wait_for_function('window.jukebox',timeout=15000)
    print('Opened',page.evaluate('[jukebox.audio.song.id,jukebox.audio.currentTime,jukebox.audio.element.readyState]'),flush=True)
    page.wait_for_function('window.jukebox && jukebox.audio.element.readyState >= 1')
    if 'song=entertainer&t=47.79' in url:
        page.wait_for_function("jukebox.audio.song.id==='entertainer' && Math.abs(jukebox.audio.currentTime-47.79)<.1")
    seek=page.locator('#seek')
    for song in ('popcorn','foggy','christmas','entertainer'):
        print('Checking',song,flush=True)
        page.locator('[data-song="'+song+'"]').click()
        page.wait_for_function("id=>jukebox.audio.song.id===id && jukebox.audio.element.seekable.length>0",arg=song)
        bounds=seek.bounding_box()
        x=bounds['x']+bounds['width']/2
        y=bounds['y']+bounds['height']/2
        page.mouse.click(x,y)
        page.wait_for_function('Math.abs(jukebox.audio.currentTime-jukebox.audio.duration/2)<.2 && !jukebox.audio.playing')
        middle=page.evaluate('jukebox.audio.currentTime')
        seek.press('ArrowRight')
        seek.press('Shift+ArrowLeft')
        assert abs(page.evaluate('jukebox.audio.currentTime')-middle-4)<.1
        seek.press('Home')
        page.locator('#playButton').click()
        page.wait_for_function('jukebox.audio.playing')
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+35,y,steps=3)
        page.mouse.move(x,y)
        assert abs(page.evaluate('jukebox.audio.currentTime')-middle)<.2
        page.mouse.up()
        page.wait_for_function('jukebox.audio.playing')
        page.locator('#playButton').click()
        seek.press('End')
        try:
            page.wait_for_function('jukebox.audio.duration-jukebox.audio.currentTime<.2')
        except Exception:
            print('End key',page.evaluate("()=>{const a=jukebox.audio;return [a.currentTime,a.duration,a.playing,a.element.paused,a.element.ended,a.element.seeking,a.element.error?.message,document.activeElement.id]}"),flush=True)
            raise
        seek.press('Shift+ArrowLeft')
        page.locator('#playButton').click()
        page.wait_for_function('jukebox.audio.element.ended',timeout=10000)
        seek.press('ArrowLeft')
        page.wait_for_function('!jukebox.audio.element.ended && !jukebox.audio.playing')
        print(song,round(middle,2),seek.get_attribute('aria-valuetext'),flush=True)
    if os.environ.get('JUKEBOX_STAGE_CAPTURE'):
        page.evaluate('jukebox.audio.seek(54.75)')
        page.wait_for_function("jukebox.scene.getObjectByName('Swing dancer robot')?.visible")
        page.screenshot(path=os.environ['JUKEBOX_STAGE_CAPTURE'])
    assert not errors,errors
    browser.close()
