process.env.SOUND_PORT = '5497'
require('./server.cjs')
const { chromium }=require('playwright-core')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
;(async()=>{
  const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  try{
    const p=await b.newPage({viewport:{width:1000,height:740},hasTouch:true,acceptDownloads:true})
    const errors=[];p.on('pageerror',e=>errors.push(e.message))
    await p.goto('http://127.0.0.1:5497')
    await p.getByText('快速体验').click()
    await p.evaluate(()=>{mapping();tryTouch('tap');candidate.v=3;candidate.controls.entry=1})
    await p.mouse.move(300,250);await p.mouse.down()
    assert.equal(await p.evaluate(()=>voices.size),1,'immediate sustained onset')
    await p.waitForTimeout(380);await p.mouse.up()
    assert.equal(await p.evaluate(()=>voices.size),0,'release')
    await p.locator('#keep').click()
    await p.evaluate(()=>mapping())
    await p.getByText('试奏自由绘画').click()
    await p.mouse.move(180,250);await p.mouse.down();await p.mouse.move(450,250,{steps:12});await p.mouse.up()
    await p.locator('#keep').click()
    await p.evaluate(()=>{draft=null;quick=false;mode=0;compose();toggleMode()})
    const draw=async(distance,step)=>{
      await p.evaluate(()=>rec())
      await p.evaluate(()=>input(1,'down',.12,.33))
      for(let i=1;i<=distance;i++){
        await p.waitForTimeout(step)
        await p.evaluate(i=>input(1,'move',.12+i*.025,.33),i)
      }
      await p.evaluate(()=>{const c=contacts.get(1);input(1,'up',c.x,c.y);commit()})
      return p.evaluate(()=>layers.at(-1).filter(n=>n.k===1&&n.action==='hit').map(n=>n.t))
    }
    // Explicit tap mode intentionally takes precedence for the same touch.
    await p.evaluate(()=>{instrument().find(r=>r.touch==='tap').controls.entry=0})
    const fast=await draw(16,30),slow=await draw(16,65),short=await draw(7,30)
    assert.equal(fast.length,slow.length);assert.ok(fast.length>short.length && short.length>0)
    assert.ok(slow.at(-1)-slow[0]>fast.at(-1)-fast[0]);console.log('距离、速度、自然节奏',fast.length,slow.length,short.length)
    await p.evaluate(()=>{const r=instrument().find(r=>r.touch==='draw');r.controls.voice=1;rec();input(2,'down',.2,.3);input(2,'move',.3,.3)})
    assert.equal(await p.evaluate(()=>voices.has(`touch-${contacts.get(2).touchKey}-draw`)),true)
    await p.waitForTimeout(330)
    assert.equal(await p.evaluate(()=>voices.has(`touch-${contacts.get(2).touchKey}-draw`)),false,'stop on idle')
    await p.evaluate(()=>{input(2,'move',.3,.18);input(2,'up',.3,.18);commit()})
    assert.equal(await p.evaluate(()=>voices.size),0)
    const chord=await p.evaluate(async()=>{
      const r=instrument().find(r=>r.touch==='tap');r.controls.entry=1;r.controls.chord=2;rec()
      input(1,'down',.21,.35,0,0,{pointerType:'touch',pressure:.5});input(2,'down',.32,.35,0,0,{pointerType:'touch',pressure:.5});input(3,'down',.43,.35)
      const supported=contacts.get(1).pressure!=null
      await new Promise(r=>setTimeout(r,100))
      for(const c of [...contacts.values()])input(c.id,'up',c.x,c.y)
      const result=layer.filter(n=>n.action==='hit').map(n=>n.f);commit();saveWork();return {result,supported}
    })
    assert.equal(chord.supported,false);assert.equal(new Set(chord.result).size,3)
    await p.evaluate(()=>undo(false));assert.equal(await p.evaluate(()=>layers.length),4)
    await p.evaluate(()=>saveWork())
    await p.reload();await p.waitForFunction(()=>rules.some(r=>r.version===2))
    const d=p.waitForEvent('download');await p.evaluate(()=>wav(history.findIndex(x=>x.type==='work')));assert.match((await d).suggestedFilename(),/\.wav$/)
    const evidence=await p.evaluate(()=>{
      const make=(clip,times)=>({id:clip+10,clip,edit:{a:0,b:5},data:times.flatMap((t,touchId)=>[{t,touchId,op:'down',pathNorm:0},{t:t+.06,touchId,op:'up',pathNorm:0}])})
      return {quiet:kinestheticFindings([make(0,[])]).length,sparse:kinestheticFindings([make(0,[.02])]).length,
        supported:kinestheticFindings([make(0,[.02,1.01,2.01]),make(1,[1.02,3.01])]).find(x=>x.feature==='onset')?.matches}
    })
    assert.deepEqual(evidence,{quiet:0,sparse:0,supported:5})
    for(const size of [[390,844],[768,1024]]){
      await p.setViewportSize({width:size[0],height:size[1]});await p.evaluate(()=>{mapping();tryTouch('draw');adjustTouch()})
      assert.equal(await p.evaluate(()=>panel.getBoundingClientRect().width<=innerWidth&&panel.scrollWidth<=panel.clientWidth+1),true)
    }
    await p.goto(pathToFileURL(resolve('SoundMotion.html')).href)
    await p.getByText('快速体验').click()
    assert.equal(await p.evaluate(()=>instrument().filter(r=>r.version===2).length),3)
    assert.deepEqual(errors,[])
    console.log('PASS: 指尖试奏、释放、距离和速度、多点和弦、压感降级、多段证据、作品/WAV、手机和平板布局、离线版')
  }finally{await b.close()}
})().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
