// Versioned fingertip rules. Legacy rules still use interpret() and their original gesture classifier.
const touchNames = { tap: '敲击', draw: '自由绘画', spread: '聚散' }
const touchFeatures = {
  tap: { onset:'按下 → 起音', duration:'接触时间 → 时值', pressure:'有效压感 → 力度', position:'位置 → 音高或音色' },
  draw: { distance:'距离与速度 → 节奏', direction:'上下方向 → 音高', turn:'转折 → 变化', pause:'停顿 → 休止或延音', duration:'持续动作 → 乐句' },
  spread: { spread:'触点距离 → 声音变化' },
}
const touchKind = {tap:0, draw:1, spread:3}
const touchOptions = {
  tap: { entry:['识别后起音（抬起确认）','触碰即响（明确敲击）'], length:['自然衰减','随接触延音'], pressure:['统一力度','有有效压感时使用'], position:['不映射','高度控制音高','左右区域分配音色'], chord:['各自发声','复合声音','多音组合','强化重音'] },
  draw: { voice:['距离触发','连续音高'], direction:['向上升高','反向','关闭'], turn:['不改变','重音','加一个音','换音色'], pause:['停顿静音','停顿保持'] },
  spread: { effect:['音高','音量','音色'], direction:['展开时增加','反向'] },
}
function touchRule(type, feature, evidence = null) {
  return { ...ruleFor(touchKind[type]), version:2, id:`touch:${type}`, touch:type, enabled:true,
    confirmed:false, source:evidence?.text || '手动建立', evidence, feature:feature || Object.keys(touchFeatures[type])[0],
    controls: { ...(type === 'tap' ? { entry:0, length:1, pressure:1, position:0, chord:0, zones:[0,1,2] }
      : type === 'draw' ? { voice:0, threshold:.065, direction:0, pitch:18, turn:0, pause:0, duration:.24 }
        : { effect:0, direction:0, s:1 }) }, example:[] }
}
function touchImport(raw) {
  if (!raw || !Number.isInteger(raw.k) || !kinds[raw.k] || !Number.isInteger(raw.v) || !tones[raw.v]) throw Error('rule')
  if (raw.version !== 2) {
    const { k,v,s,input,output,reverse,min,max,low,high,enabled } = raw
    const r = { ...ruleFor(k),v,s:Number.isFinite(s) ? Math.max(.3,Math.min(2,s)) : 1, enabled:enabled!==false, confirmed:true, source:'导入的历史映射' }
    if (Object.hasOwn(inputs,input) && Object.hasOwn(outputs,output) && [min,max,low,high].every(Number.isFinite) && min>=0 && max>min && low>=0 && high<=1 && high>low) Object.assign(r,{input,output,reverse:!!reverse,min,max,low,high})
    return r
  }
  if (!Object.hasOwn(touchKind,raw.touch) || touchKind[raw.touch]!==raw.k) throw Error('touch')
  const r = touchRule(raw.touch, Object.hasOwn(touchFeatures[raw.touch],raw.feature) ? raw.feature : undefined)
  r.v = raw.v
  r.enabled = raw.enabled !== false
  r.confirmed = true
  if (typeof raw.source === 'string') r.source = raw.source.slice(0,240)
  for (const [key, labels] of Object.entries(touchOptions[raw.touch])) {
    const i = raw.controls?.[key]
    if (Number.isInteger(i) && labels[i]) r.controls[key] = i
  }
  for (const [key,min,max] of [['threshold',.02,.16],['pitch',0,24],['duration',.08,.65],['s',.4,3]]) {
    const v = raw.controls?.[key]
    if (Object.hasOwn(r.controls,key) && Number.isFinite(v)) r.controls[key] = Math.max(min,Math.min(max,v))
  }
  if (raw.touch==='tap' && Array.isArray(raw.controls?.zones) && raw.controls.zones.length===3 && raw.controls.zones.every(v=>Number.isInteger(v)&&tones[v])) r.controls.zones = raw.controls.zones.slice()
  return r
}
function touchActive() {
  return (page==='trial' ? [candidate] : page==='create' ? instrument() : []).filter(r=>r?.version===2 && r.enabled!==false && (page==='trial'||r.confirmed===true))
}
const touchState = { batch:[], allow:new Map(), serial:0, spread:false, lastTap:null, tapTimes:[] }
const TOUCH_WINDOW=.048, TOUCH_PAUSE=.24, TOUCH_JITTER=.003, TOUCH_DRAW=.023
function touchReset() {
  touchState.batch=[]; touchState.spread=false; touchState.lastTap=null; touchState.tapTimes=[]
}
function touchRead(e,c,meta) {
  const previous=c.touchPoint
  const dt=previous ? Math.max(.001,e.t-previous.t) : 0
  const ax=c.motionAnchor?.x ?? e.x, ay=c.motionAnchor?.y ?? e.y
  const dx=e.x-ax, dy=e.y-ay, d=Math.hypot(dx,dy)
  const moving=d>=TOUCH_JITTER
  const angle=Math.atan2(dy,dx)
  c.touchKey ??= ++touchState.serial
  c.touchDistance ??= 0
  c.touchMotion ??= e.t
  c.motionAnchor ??= {x:e.x,y:e.y}
  const pause=e.t-c.touchMotion
  let turn=0, curvature=0
  if(moving){
    const change=c.touchAngle==null ? 0 : Math.atan2(Math.sin(angle-c.touchAngle),Math.cos(angle-c.touchAngle))
    curvature=change/d
    c.touchDistance+=d
    if(c.turnAnchor===undefined){c.turnAnchor=angle;c.turnPath=c.touchDistance;c.turnSegment=d}
    else if(c.touchDistance-c.turnPath>=.016 && c.turnSegment>=.012){
      const bend=Math.atan2(Math.sin(angle-c.turnAnchor),Math.cos(angle-c.turnAnchor))
      if(Math.abs(bend)>=Math.PI*.32 && e.t-(c.lastTurn??-1)>=.12){turn=bend;c.lastTurn=e.t}
      c.turnAnchor=angle;c.turnPath=c.touchDistance;c.turnSegment=d
    }else c.turnSegment+=d
    c.touchAngle=angle;c.motionAnchor={x:e.x,y:e.y};c.touchMotion=e.t
  }
  if(meta){
    const {pointerType,pressure,width,height}=meta
    c.pointerType=pointerType
    if(Number.isFinite(width)&&Number.isFinite(height)){e.width=width;e.height=height}
    // Mouse's normative 0.5 is not pressure. Require two distinct non-default, non-release readings.
    if((pointerType==='pen'||pointerType==='touch') && Number.isFinite(pressure) && pressure>0 && pressure<=1 && pressure!==.5 && (e.op==='down'||e.op==='move')){
      c.rawPressure??=pressure
      if(Math.abs(pressure-c.rawPressure)>=.02 && e.t>c.start+.005) touchState.allow.set(pointerType,true)
    }
    if(touchState.allow.has(pointerType) && Number.isFinite(pressure) && pressure>0 && pressure<=1 && (e.op==='down'||e.op==='move')) c.pressure=pressure
  }
  if(e.op==='down'){
    e.touchInterval=touchState.lastTap===null?null:e.t-touchState.lastTap
    touchState.lastTap=e.t
    touchState.tapTimes=touchState.tapTimes.filter(t=>e.t-t<=1).concat(e.t)
    e.contactsPerSecond=touchState.tapTimes.length
    c.touchInterval=e.touchInterval
  }
  const peers=[...contacts.values()].filter(p=>!p.src && p!==c)
  Object.assign(e,{touchId:c.touchKey,pointerType:c.pointerType, pathNorm:c.touchDistance, segment:moving?d:0,
    fromX:ax,fromY:ay,speedNorm:moving?d/Math.max(.001,pause):0, direction:moving?angle:c.touchAngle,
    curvature,turn,idle:pause, moving, pressure:c.pressure,touchInterval:c.touchInterval,
    overlap:peers.map(p=>({id:p.touchKey,offset:c.start-p.start,duration:Math.max(0,e.t-Math.max(c.start,p.start))})),
    simultaneous:1+peers.filter(p=>Math.abs(c.start-p.start)<=TOUCH_WINDOW).length })
  c.touchPoint=e
  return e
}
function touchPitch(tone, semitone) {
  if(scale){ const notes=[-24,-21,-17,-14,-12,-10,-8,-5,-3,0,2,4,7,9,12,14,16,19,21,24]; semitone=notes.reduce((a,b)=>Math.abs(b-semitone)<Math.abs(a-semitone)?b:a) }
  return ([1,4].includes(tone)?98:262)*2**(semitone/12)
}
function touchNote(c,r,e,action,{tone=r.v,pitch=0,gain=.55,length=.12,key='',at}={}) {
  const id=`touch-${c.touchKey}-${r.touch}${key}`
  const n={id,k:r.k,action,f:touchPitch(tone,pitch),v:tone,gain,tail:action==='hit'?Math.max(.025,length*.35):.025,
    life:action==='hit' && tone!==1 ? length : undefined, x:e.x,y:e.y,bright:.57,echo:.035,pan:(e.x-.5)*.5}
  if(action==='move') c.touchVoices?.add(id)
  soundEvent(n,at)
  if(page==='trial' && (action==='move'||action==='hit')){
    attempt=true;$('keep').disabled=false
    $('feedback').textContent=touchSummary(r)+(c.pressure!=null?' · 检测到可变化压力':'')
  }
}
function touchEnd(c,type) {
  for(const id of c.touchVoices||[]) if(!type||id.endsWith('-'+type)){
    soundEvent({id,action:'end',x:c.x,y:c.y}); c.touchVoices.delete(id)
  }
}
function touchOnset(c,r,e,volumeScale=1,offset=0,forceHit=false,at=undefined,forcedTone=undefined){
  const o=r.controls,z=Math.min(2,Math.floor(e.x*3))
  const tone=forcedTone??(o.position===2?o.zones[z]:r.v)
  const pitch=(o.position===1?(1-e.y)*24-12:0)+offset
  const gain=(o.pressure && e.pressure!=null?.24+.55*e.pressure:.55)*volumeScale
  const sustain=o.length===1 && tone>=3 && !forceHit && e.op!=='up' && !c.touchReleased
  const length=o.length===1 && tone!==1 ? Math.max(.07,Math.min(.65,e.duration||.17)) : .15
  touchNote(c,r,e,sustain?'move':'hit',{tone,pitch,gain,length,at})
  if(sustain) c.tapHeld={r,tone,pitch,volumeScale}
}
function touchEnqueue(c,r,e){
  if(c.tapSent)return
  c.tapSent=true
  if(!r.controls.chord){touchOnset(c,r,e,1,0,false,e.takeTime);return}
  touchState.batch.push({c,r,e,deadline:audio.currentTime+TOUCH_WINDOW})
}
function touchFlush(force=false){
  const q=touchState.batch
  while(q.length&&(force||q[0].deadline<=audio.currentTime)){
    const head=q[0], pack=[]
    while(q.length&&q[0].r===head.r&&q[0].e.t-head.e.t<=TOUCH_WINDOW)pack.push(q.shift())
    const {c,r,e}=head, count=pack.length, at=recording?now():undefined
    if(count===1) touchOnset(c,r,e,1,0,false,at)
    else if(r.controls.chord===3) touchOnset(c,r,e,1.42,0,true,at)
    else if(r.controls.chord===1){
      touchOnset(c,r,e,.7,0,true,at); touchOnset(c,r,e,.48,-5,true,at,(r.v+2)%tones.length)
    }else for(const [i,p] of pack.entries()) touchOnset(p.c,r,p.e,.82/Math.sqrt(count),[0,4,7,12][i%4],true,at)
  }
}
function touchPerformance(e,c,active=touchActive()){
  if(!active.length)return
  c.touchVoices??=new Set()
  const tap=active.find(r=>r.touch==='tap'), draw=active.find(r=>r.touch==='draw'), spread=active.find(r=>r.touch==='spread')
  if(e.op==='up'||e.op==='cancel'){
    c.touchReleased=true
    if(e.op==='cancel')touchState.batch=touchState.batch.filter(p=>p.c!==c)
    if(e.op==='up' && tap && !tap.controls.entry && !c.touchDraw && !c.touchPinch && e.pathNorm<TOUCH_DRAW){
      touchEnqueue(c,tap,{...e,t:c.start,takeTime:c.takeStart})
    }
    touchEnd(c)
    return
  }
  if(e.op==='down'){
    c.takeStart=recording?now():undefined
    if(tap?.controls.entry)touchEnqueue(c,tap,{...e,takeTime:c.takeStart})
    return
  }
  if(c.tapHeld && tap && e.pressure!=null && tap.controls.pressure){
    const {tone,pitch,volumeScale}=c.tapHeld
    touchNote(c,tap,e,'move',{tone,pitch,gain:(.24+.55*e.pressure)*volumeScale})
  }
  if(e.kind===3){
    touchState.spread=true
    for(const p of contacts.values())if(!p.src){p.touchPinch=true;touchEnd(p,'draw')}
    if(spread){
      const o=spread.controls,a=clamp(.5+((e.dist??.5)-.36)*o.s*(o.direction?-1:1))
      const owner=[...contacts.values()].find(p=>!p.src)||c
      owner.touchVoices??=new Set()
      touchNote(owner,spread,e,'move',{tone:o.effect===2?Math.round(a*4):spread.v,pitch:o.effect===0?24*a-12:0,gain:o.effect===1?.16+.55*a:.48})
    }
    return
  }
  if(!draw||e.op!=='move'||!e.moving||c.touchPinch||(tap?.controls.entry&&c.tapSent))return
  // With a spread rule, wait briefly on multi-touch to avoid playing stray lines at pinch onset.
  if(spread && e.count>1 && e.overlap.some(p=>p.duration<.10) && !e.translation)return
  if(e.pathNorm<TOUCH_DRAW)return
  c.touchDraw=true
  const o=draw.controls
  const dy=e.fromY-e.y
  c.touchPitch=clamp(((c.touchPitch??0)+(o.direction===2?0:dy*2*o.pitch*(o.direction===1?-1:1)))/48+.5)*48-24
  let turn=o.turn && e.turn, tone=turn&&o.turn===3?(draw.v+1)%tones.length:(c.drawTone??draw.v)
  if(turn&&o.turn===3)c.drawTone=tone
  const pitch=o.direction===2?0:c.touchPitch
  if(o.voice===1){
    if(e.t-(c.lastDraw??-1)>.024||turn){
      touchNote(c,draw,e,'move',{tone,pitch,gain:turn&&o.turn===1?.78:.53})
      c.lastDraw=e.t
    }
    // An extra note is deliberately an accent layer, not the distance engine running in parallel.
    if(turn&&o.turn===2)touchNote(c,draw,e,'hit',{tone,pitch,gain:.35,length:.1})
    return
  }
  if(e.idle>=TOUCH_PAUSE)c.distanceCarry=0
  c.distanceCarry=(c.distanceCarry||0)+e.segment
  if(turn&&o.turn===1)c.drawAccent=true
  if(c.distanceCarry>=o.threshold && e.t-(c.lastDraw??-1)>.026){
    const n=Math.min(4,Math.floor(c.distanceCarry/o.threshold))
    c.distanceCarry%=o.threshold
    for(let j=0;j<n;j++)touchNote(c,draw,e,'hit',{tone,pitch,gain:(c.drawAccent?.83:.55)/Math.sqrt(n),length:o.duration})
    c.drawAccent=false;c.lastDraw=e.t
  }
  if(turn&&o.turn===2) touchNote(c,draw,e,'hit',{tone,pitch,gain:.4,length:.1})
}
function touchTick(){
  const active=touchActive();if(!active.length)return
  touchFlush()
  const draw=active.find(r=>r.touch==='draw'), t=audio.currentTime-origin
  if(draw?.controls.voice===1 && !draw.controls.pause)for(const c of contacts.values())if(t-c.touchMotion>=TOUCH_PAUSE)touchEnd(c,'draw')
}
function touchSummary(r){
  const o=r.controls
  return touchNames[r.touch]+' · '+tones[r.v]+' · '+(r.touch==='draw'?touchOptions.draw.voice[o.voice]:r.touch==='tap'?touchOptions.tap.entry[o.entry]:touchOptions.spread.effect[o.effect])
}
