process.env.SOUND_PORT = '5496'
require('./server.cjs')
const { chromium } = require('playwright-core')
;(async () => {
  const b = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  })
  try {
    let p = await b.newPage({ hasTouch: true })
    p.setDefaultTimeout(20000)
    await p.setViewportSize({width:1180,height:820})
    let errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.stack)
    })
    let run = (fn,arg) => p.evaluate(fn,arg)
    let shot = async (name) => {
      await p.waitForTimeout(280)
      await p.screenshot({ path: name + '.jpg' })
    }
    await p.goto('http://127.0.0.1:5496')
    await shot('home-new')
    await p.setViewportSize({ width: 1180, height: 820 })
    await p.locator('.controls.home button').first().click()
    await shot('modes-new')
    await p.locator('.modes button').first().click()
    await p.locator('.primary').click()
    await run(()=>{pause();pause();restart()})
    await p.touchscreen.tap(320, 300)
    await run(() => {
      advance()
      advance()
    })
    await p.mouse.move(300, 300)
    await p.mouse.down()
    await p.mouse.move(400, 200, { steps: 6 })
    await p.mouse.up()
    await run(() => {
      advance()
      advance()
    })
    await p.mouse.down()
    await p.waitForTimeout(630)
    await p.mouse.up()
    await run(() => {
      advance()
      advance()
      advance()
    })
    await run(()=>{
      const tapped=collection()[0]
      review(tapped)
      seek(tapped.duration,false)
    })
    await shot('discover')
    await run(()=>{
      const next=suggest().map(a=>a.k)
      if(collection().length!==4||![0,1,2].every(k=>next.includes(k)))throw Error('incomplete actions')
    })
    await p.locator('.dock .primary').click()
    await shot('map-new')
    await p.locator('.picks .primary').first().click()
    await p.touchscreen.tap(350, 300)
    await p.locator('#keep').click()
    await p.locator('header .primary').click()
    await p.locator('.dock .primary').click()
    await p.touchscreen.tap(350, 300)
    await run(() => {
      commit()
      saveWork()
      lib()
      mapping()
      tryRule(1)
    })
    await p.mouse.down()
    await p.mouse.move(380, 210, { steps: 4 })
    await p.mouse.up()
    await run(() => {
      candidate.reverse = true
      keep()
      rec()
    })
    await p.touchscreen.tap(300, 300)
    await run(() => {
      commit()
      saveWork()
      saveWork()
      if (history.filter((r) => r.type === 'work').length !== 1) throw Error('duplicate')
      playWork()
    })
    await run(()=>{input(73,'down',.15,.6)})
    for(let j=1;j<70;j++){
      await run(j=>input(73,'move',.15+j*.01,.42+.14*Math.sin(j*.12)),j)
    }
    await shot('studio')
    await run(()=>input(73,'up',.84,.54))
    console.log(await run(() => {
      if(layers.length!==2||rules.length!==2||voices.size)throw Error('studio')
      return [layers.length, rules.length, voices.size]
    }))
    await p.reload()
    await p.waitForTimeout(350)
    await p.waitForFunction(() => history.some((r) => r.type === 'work'))
    await run(() => archive(2))
    await shot('works')
    await p.locator('article .primary').first().click()
    console.log(await run(() => [playing, events.length]))

    let dl = p.waitForEvent('download')
    await run(() => {
      loop = false
      base = audio.currentTime - 7.99
      wav(history.findIndex((r) => r.type === 'work'))
    })
    let bytes = require('fs').readFileSync(await (await dl).path())
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || !bytes.subarray(44).some((x) => x))
      throw Error('silent wave')
    await p.waitForFunction(()=>!playing)
    console.log('WAV', bytes.length, await run(() => playing))
    await p.reload()
    await p.waitForTimeout(600)
    await run(() => archive(1))
    await p
      .locator('[data-k]+button')
      .first()
      .click({ timeout: 800 })
      .catch(() => run(() => tryRule(0)))
    await p.touchscreen.tap(220, 220)
    await run(() => {
      keep()
      home()
      choose('listen')
      enter(0)
      beginRound()
    })
    if(process.env.FAST_ROUND)await run(()=>{for(let i=0;i<7;i++)advance()})
    await p.waitForFunction(() => page === 'review', null, { timeout: 85000 })
    console.log('quiet', await run(() => [collection().length, suggest().length]))
    await run(() => {
      if (suggest().length || collection().length !== 4) throw Error('quiet')
      choose('listen')
      enter(0)
      beginRound()
    })
    let cdp = await p.context().newCDPSession(p)
    let send = (name, xs) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: 'touch' + name,
        touchPoints: xs.map((x, id) => ({ id, x, y: 300 })),
      })
    for (let n of [1, 2, 3, 5]) {
      let points = Array.from({ length: n }, (_, i) => 200 + i * 110)
      await send('Start', points)
      await send(
        'Move',
        points.map((x) => x + 42),
      )
      await send('End', [])
    }
    await send('Start', [300, 500])
    await send('Move', [220, 580])
    await send('End', [])
    console.log(
      'multi',
      await run(() => [
        Math.max(...record.data.map((e) => e.count)),
        record.data.some((e) => e.kind === 3),
        contacts.size,
      ]),
    )
    await run(() => {
      finish(true)
      choose('listen')
      enter(1)
    })
    await run(() => authorize(session))
    console.log('camera', await run(() => [page, connected]))
    await run(()=>{if(!connected)throw Error('camera');beginRound()})
    await p.waitForTimeout(350)
    await run(()=>home())
    await run(() => {
      home()
      choose('listen')
      enter(2)
    })
    await run(() => authorize(session))
    await run(() => beginRound())
    await run(() => {
      tilt({ gamma: 10, beta: 5 })
      tilt({ gamma: 34, beta: 5 })
      shake({ acceleration: { x: 6, y: 0, z: 1 } })
    })
    console.log('motion', await run(() => record.data.map((e) => e.kind).filter(Number.isInteger)))
    await run(() => home())
    await run(() => {
      quickStart()
      toggleMode()
      rec()
      input(81, 'down', 0.44, 0.44)
      input(81, 'up', 0.44, 0.44)
      studioPause()
      studioPause()
      commit()
      playWork()
      rec()
      input(84, 'down', 0.4, 0.35)
      input(84, 'up', 0.4, 0.35)
      commit()
      updateLayer(0, 0)
      if (mix().length !== 1) throw Error('Mute')
      updateLayer(1, 1)
      updateLayer(0, 2)
      if (layers.length !== 1) throw Error('layer')
      undo(false)
      panel.close()
      home()
    })
    await run(() => {
      quickStart()
      loop = false
      rec()
      input(42, 'down', 0.3, 0.4)
      input(42, 'up', 0.3, 0.4)
      pause()
      drawStudio()
      pause()
      commit()
      saveWork()
      archive(0)
    })
    await p.locator('[data-id]+div button').first().click()
    await run(() => {
      editView()
      applyEdit()
      mapping()
      tryRule(1)
      adjust()
    })
    await p.locator('dialog select').first().selectOption('x')
    await run(() => {
      panel.close()
      home()
      choose('listen')
      enter(1)
    })
    let failurePage = await b.newPage()
    await failurePage.route('**/pose.task', (route) => route.abort())
    await failurePage.goto('http://127.0.0.1:' + process.env.SOUND_PORT)
    let failedState = await failurePage.evaluate(async () => {
      choose('listen')
      await enter(1)
      await authorize(session)
      return [page, panel.open, connected, !!stream]
    })
    console.log('model failure', failedState)
    if (failedState[2] || failedState[3] || !failedState[1]) throw Error('camera cleanup')
    await failurePage.close()
    await run(() => {
      panel.close()
      home()
      choose('listen')
      enter(1)
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.reject(Error()) },
      })
    })
    await run(() => authorize(session))
    console.log('denied', await run(() => [page, panel.open, connected]))
    await run(() => {
      enter(0)
      home()
      choose('listen')
      Object.defineProperty(window, 'DeviceOrientationEvent', { value: undefined, configurable: true })
      enter(2)
    })
    console.log('unsupported', await run(() => [page, panel.open, connected]))
    await run(() => {
      enter(0)
      home()
    })
    await run(() => {
      let version = history.findIndex((r) => r.type === 'rules')
      restore(version)
      let old = history.findIndex((r) => r.type === 'work')
      delete history[old].duration
      delete history[old].loop
      openWork(old)
      if (!playing || duration() !== 8) throw Error('migration')
      home()
      let r = { ...record, type: 'sense', clip: 0, edit: { a: 0, b: 12 }, data: [] }
      for (let t of [0.5, 1, 1.5])
        r.data.push({ id: 5, op: 'down', t }, { id: 5, op: 'up', t: t + 0.26, kind: 0 })
      if (actions(r).filter((a) => evidence(a)).length !== 3) throw Error('down')
      let rule = { ...ruleFor(1), reverse: true }
      if (interpret(rule, { y: 0.2 }, 1).f >= interpret(rule, { y: 0.8 }, 1).f) throw Error('reverse')
    })
    await run(() => {
      home()
      quickStart()
      rec()
      input(31, 'down', 0.25, 0.35)
      input(31, 'up', 0.25, 0.35)
      mapping()
      tryRule(1)
      input(65, 'down', 0.3, 0.35)
      input(65, 'move', 0.33, 0.29)
      input(65, 'up', 0.33, 0.29)
      keep()
      if (page !== 'create' || !recording || !playing || !layer.length) throw Error('draft')
      commit()
      if (!layers[0].length) throw Error('first layer')
      layerView()
      panel.close()
      settings()
      panel.close()
      home()
    })
    for (let [width, height] of [
      [1366, 768],
      [1440, 900],
      [1280, 800],
      [1180, 820],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [844, 390],
      [360, 800],
    ]) {
      await p.setViewportSize({ width, height })
      let layout = await run(() => {
        let errors = []
        for (let render of [
          home,
          () => choose('listen'),
          () => enter(0),
          beginRound,
          () => review(history.find((x) => x.type === 'sense')),
          mapping,
          () => tryRule(0),
          compose,
          archive,
          ()=>archive(1),
          ()=>archive(2),
        ]) {
          render()
          for (let el of document.querySelectorAll(
            'header,.dock,.clips,.center,.space,.controls,.bar',
          )) {
            let box = el.getBoundingClientRect()
            if (
              box.left < -1 ||
              box.right > innerWidth + 1 ||
              box.bottom > innerHeight + 1 ||
              el.scrollWidth > el.clientWidth + 2
            )
              errors.push([page + el.className, el.scrollWidth, el.clientWidth, box.top, box.bottom])
          }
        }
        return errors
      })
      console.log(width, layout)
      if (layout.length) errors.push(String(width) + JSON.stringify(layout))
    }
    await p.setViewportSize({width:1180,height:820})
    await run(()=>{home();choose('listen');enter(0)})
    await shot('ready')
    await run(()=>beginRound())
    await p.mouse.move(200,320)
    await p.mouse.down()
    await p.mouse.move(650,415,{steps:28})
    await shot('listening')
    await p.mouse.up()
    await run(()=>{
     finish(true)
     mapping()
     tryRule(1)
     if(!candidate.example.length)throw Error('missing example')
    })
    await shot('trial')
    await run(()=>{home();archive(0)})
    await shot('sessions')
    await run(()=>{archive(1)})
    await shot('instrument')
    await run(()=>{home();quickStart();rec();input(1,'down',.45,.55);input(1,'up',.45,.55);commit();layerView()})
    await shot('layers')
    await run(()=>{panel.close();home()})
    await p.setViewportSize({width:390,height:844})
    await shot('phone-new')
    await p.goto(require('url').pathToFileURL(require('path').resolve('SoundMotion.html')).href)
    await p.locator('.controls.home button').first().click()
    await p.locator('.modes button').first().click()
    await p.locator('.primary').first().click()
    await p.touchscreen.tap(160,280)
    if(!await run(()=>record.data.some(e=>e.kind===0)))throw Error('offline')
    if (errors.length) throw Error(errors.join())
    console.log('PASS')
  } finally {
    await b.close()
  }
})().then(
  () => process.exit(),
  (e) => {
    console.log(e.message)
    process.exit(1)
  },
)
