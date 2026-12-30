// Use the original synthesis score, not inferred emotions or invented acoustic labels.
function musicalFeatures(index) {
  const notes=score.filter(n=>n[0]===index).sort((a,b)=>a[1]-b[1])
  const onsets=[...new Set(notes.map(n=>n[1]))]
  const strength=n=>[.29,.57,.16,.15,.13][n[3]]
  const accents=notes.filter(n=>{
    const nearby=notes.filter(m=>m!==n && Math.abs(m[1]-n[1])<=.8)
    return nearby.length && strength(n)>1.35*nearby.reduce((sum,m)=>sum+strength(m),0)/nearby.length
  }).map(n=>n[1])
  const pitch=[]
  // Only the monophonic melodic source gives an unambiguous direction.
  if(index===1)for(let i=1;i<notes.length;i++)pitch.push([notes[i][1],Math.sign(notes[i][2]-notes[i-1][2])])
  const rests=[];let end=0
  for(const [,t,,,d] of notes){if(t-end>=.17)rests.push([end,t]);end=Math.max(end,t+d)}
  if(12-end>=.17)rests.push([end,12])
  return {notes,onsets,accents,pitch,rests,density:t=>onsets.filter(a=>Math.abs(a-t)<=.62).length,
    active:t=>notes.filter(n=>n[1]<=t && t<n[1]+n[4])}
}
function touchStrokes(r){
  const points=new Map(), strokes=[]
  for(const e of r.data){
    if(e.touchId==null||e.src)continue
    if(e.op==='down')points.set(e.touchId,[e])
    else if(points.has(e.touchId)){
      const p=points.get(e.touchId);p.push(e)
      if(e.op==='cancel')points.delete(e.touchId)
      if(e.op==='up'){
        points.delete(e.touchId)
        const t=p[0].t
        if(e.t<r.edit.a || t>r.edit.b)continue
        const bounded=p.filter(e=>e.t>=r.edit.a&&e.t<=r.edit.b)
        strokes.push({p:bounded,t,end:e.t,path:e.pathNorm,duration:e.t-t,pinch:p.some(e=>e.kind===3||e.pinchRelease),
          tap:t>=r.edit.a&&e.t<=r.edit.b&&e.pathNorm<TOUCH_DRAW&&!p.some(e=>e.kind===3||e.pinchRelease)})
      }
    }
  }
  return strokes
}
function kinestheticFindings(records){
  const entries=new Map(), countable=new Map()
  function add(feature,type,r,t,match,delta=null){
    const key=`${r.id??r.sessionId}:${r.clip}:${Math.floor(t*2)}`
    if(!entries.has(feature))entries.set(feature,{type,windows:new Map()})
    const windows=entries.get(feature).windows
    if(!windows.has(key))windows.set(key,{match,r,t,delta})
  }
  function proximity(r,name,features,t,max=.14){
    if(!features.length)return
    const d=Math.min(...features.map(a=>Math.abs(t-a)))
    const key=`${r.id}:${name}`
    if(!countable.has(key)){
      let seen=0, n=0
      for(let s=r.edit.a;s<r.edit.b;s+=.035){n++;if(features.some(a=>Math.abs(s-a)<=max))seen++}
      countable.set(key,n?seen/n:1)
    }
    add(name,name==='onset'?'tap':'draw',r,t,d<=max,d)
  }
  for(const r of records){
    const f=musicalFeatures(r.clip), speeds=new Map(), hold=new Map()
    for(const a of touchStrokes(r)){
      if(a.tap){
        if(f.onsets.length>1)proximity(r,'onset',f.onsets,a.t)
        const active=f.active(a.t);if(active.length)hold.set(Math.floor(a.t*2),{t:a.t,x:Math.max(...active.map(n=>n[4])),y:a.duration})
      }
      if(a.pinch||a.path<TOUCH_DRAW)continue
      for(const e of a.p){
        if(e.op==='hold'||e.op==='down')continue
        if(e.turn)proximity(r,'turn',f.accents,e.t,.18)
        if(e.moving&&e.idle>=TOUCH_PAUSE&&e.t-e.idle>=r.edit.a&&e.t-e.idle>a.t+.02){
          const start=e.t-e.idle,mid=(start+e.t)/2
          proximity(r,'pause',f.rests.map(([a,b])=>(a+b)/2),mid,.16)
        }
        if(!e.moving||e.op!=='move')continue
        const w=Math.floor(e.t*2), item=speeds.get(w)||{t:e.t,x:f.density(e.t),speeds:[],dy:0}
        if(e.idle<TOUCH_PAUSE)item.speeds.push(e.speedNorm)
        item.dy+=e.fromY-e.y;speeds.set(w,item)
      }
    }
    for(const s of speeds.values()){
      const p=f.pitch.find(([t])=>s.t>=t&&s.t<t+.8)
      if(p && Math.abs(s.dy)>=.018)add('direction','draw',r,s.t,p[1]*s.dy>0)
    }
    for(const [key,items,minX,minY,type] of [['distance',[...speeds.values()].filter(s=>s.speeds.length>=2).map(s=>({...s,y:s.speeds.reduce((a,b)=>a+b,0)/s.speeds.length})),1,.07,'draw'],['duration',[...hold.values()],.18,.10,'tap']]){
      items.sort((a,b)=>a.t-b.t)
      // Disjoint comparisons keep a single gesture/window from being counted repeatedly.
      for(let i=1;i<items.length;i+=2){const a=items[i-1],b=items[i];if(Math.abs(b.x-a.x)>=minX&&Math.abs(b.y-a.y)>=minY)add(key,type,r,b.t,(b.x-a.x)*(b.y-a.y)>0)}
    }
  }
  const wording={onset:'敲击常靠近原曲起音。可试试保留自然节奏。',turn:'画线转折常靠近原曲重音。可试试让转折产生重音。',pause:'画线停顿常靠近乐谱留白。可试试让停顿留白。',direction:'有声时段内，画线与旋律升降常同向。可试试用上下方向改变音高。',distance:'原曲起音更密的局部，画线速度常同向增加。可试试按距离发声。',duration:'原曲持续时值更长的局部，接触时间也常较长。可试试随接触延音。'}
  return [...entries].flatMap(([feature,{type,windows}])=>{
    const all=[...windows.values()], matches=all.filter(x=>x.match), ratio=matches.length/all.length
    const baseline=all.reduce((sum,x)=>sum+(countable.get(`${x.r.id}:${feature}`)??.5),0)/all.length
    const clipsUsed=new Set(matches.map(x=>x.r.clip)).size
    if(matches.length<3||ratio<.7||ratio<baseline+.16||(!['direction'].includes(feature)&&clipsUsed<2&&matches.length<4))return []
    const delta=matches[0].delta==null?null:matches.reduce((sum,x)=>sum+x.delta,0)/matches.length
    const sample=matches[0]
    return [{type,feature,text:wording[feature],matches:matches.length,total:all.length,clips:clipsUsed,delta,t:sample.t,recordId:sample.r.id,
      points:touchStrokes(sample.r).find(a=>!a.pinch&&a.p.length&&sample.t>=a.t-.55&&sample.t<=a.end+.4)?.p||[]}]
  }).sort((a,b)=>b.clips-a.clips||b.matches-a.matches)
}
let touchPreview=false
let touchSuggestions=[], dismissedTouch=new Set(), instrumentName='当前乐器'
function ruleIdentity(r){return r.version===2 ? r.id : `legacy:${r.k}`}
function ruleLabel(r){return r.version===2? touchSummary(r) : `${kinds[r.k]} · ${tones[r.v]}`}
function escText(s){return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
function touchCards(){
  touchSuggestions=kinestheticFindings(extraHistory?history.filter(r=>r.type==='sense'):collection())
  const cards=touchSuggestions.map((a,i)=>dismissedTouch.has(a.feature)?'':`<article><h3>${touchFeatures[a.type][a.feature]}</h3><p>${a.text}</p><small>${a.matches}/${a.total} 个独立观察 · ${a.clips} 种乐段${a.delta==null?'':` · 匹配平均相差 ${Math.round(a.delta*1000)} 毫秒`}</small><div class="row">${mainBtn('试试这条建议',`tryTouch('${a.type}',${i})`)}${btn('略过',`dismissedTouch.add('${a.feature}');mapping()`,'plain')}${btn('听对应片段',`openTouchEvidence(${i})`,'plain')}</div></article>`).join('')
  return `<div class="touch-lab"><h3>指尖与声音</h3><small>只比较记录与原曲在时间上的关系，不代表情绪或因果。</small><div class="picks">${cards}</div>${cards?'':'<p>还没有充分的关联证据。可以继续感知，也可以手动试奏。</p>'}<div class="row">${Object.entries(touchNames).map(([type,name])=>btn('试奏'+name,`tryTouch('${type}')`)).join('')}${btn('继续感知',"choose('listen')",'plain')}</div></div>`
}
function openTouchEvidence(i){const a=touchSuggestions[i], r=history.find(r=>r.id===a.recordId);if(r){review(r);focusAt(a.t)}}
function tryTouch(type,index=-1,edit=false){
  unlock()
  const a=touchSuggestions[index], saved=(page==='create'?instrument():rules).find(r=>r.version===2&&r.touch===type)
  candidate=structuredClone(edit&&saved?saved:touchRule(type,a?.feature,a?{text:a.text,matches:a.matches,total:a.total,clips:a.clips,delta:a.delta,recordId:a.recordId,t:a.t}:null))
  candidate.enabled=true;candidate.confirmed=false
  if(a){candidate.example=structuredClone(a.points);if(a.feature==='turn')candidate.controls.turn=1}
  mode=0;trial()
}
function trialTouch(){
  change('trial');origin=audio.currentTime
  ui.innerHTML=header('试奏 · '+touchNames[candidate.touch],device())+
    hint(candidate.touch==='tap'?'在画布上试敲；也可以让手指停一会儿。':candidate.touch==='draw'?'自由画一笔，试着改变速度、方向或停一停。':'两指靠近或展开；电脑可按 Shift 拖动。')+
    `<div class="dock"><small id="feedback"></small><div class="row">${btn('放弃本次修改','mapping()')}${candidate.example.length?btn('试听原动作','demoTouch()'):''}${btn('换一种声音','candidate.v=(candidate.v+1)%5;refreshTouchTrial()')}${btn('调整方式','adjustTouch()')}<button class="primary" id="keep" disabled onclick="keepTouch()">确认并保存</button></div></div>`
  refreshTouchTrial()
}
function refreshTouchTrial(){
  if(contacts.size || touchState.batch.length)endContacts()
  touchPreview=false;session++;touchReset();stopSound();attempt=false
  $('keep').disabled=true;$('feedback').textContent=touchSummary(candidate)+' · 试奏后可确认'
}
function demoTouch(){
  refreshTouchTrial()
  touchPreview=true
  const points=candidate.example, sample=new Map(), token=++session, start=audio.currentTime, p0=points[0].t
  let i=0
  function tick(){
    if(page!=='trial'||session!==token)return
    while(i<points.length && audio.currentTime-start>=points[i].t-p0){
      const e=points[i++], k=e.touchId
      if(!sample.has(k))sample.set(k,{touchKey:`demo-${++touchState.serial}`,start:e.t})
      const c=sample.get(k);Object.assign(c,{x:e.x,y:e.y,touchMotion:e.t})
      touchPerformance(e,c,[candidate])
    }
    if(i<points.length)requestAnimationFrame(tick)
    else {for(const c of sample.values()){c.touchReleased=true;touchEnd(c)}touchFlush(true);touchPreview=false}
  }
  tick()
}
const touchControlLabels={entry:'起音方式',length:'持续方式',pressure:'力度',position:'触点位置',chord:'同时敲击',voice:'发声方式',direction:'方向',turn:'转折处理',pause:'停顿处理',effect:'作用参数'}
function adjustTouch(){
  const {touch,controls:o}=candidate
  const pick=([k,labels])=>`<label>${touchControlLabels[k]} <select onchange="candidate.controls.${k}=+this.value;drawTouchControls()">${labels.map((v,i)=>`<option value="${i}" ${i===o[k]?'selected':''}>${v}</option>`).join('')}</select></label>`
  const slider=(k,name,min,max,step)=>`<label>${name} ${range(`candidate.controls.${k}=+this.value;this.nextElementSibling.textContent=this.value`,o[k],min,max,step,name)} <small>${o[k]}</small></label>`
  const pairs=Object.entries(touchOptions[touch])
  const first=touch==='tap'?pairs.slice(0,2):touch==='draw'?pairs.slice(0,2):pairs
  const rest=pairs.slice(first.length)
  popup(`<h2>调整${touchNames[touch]}</h2><div class="touch-settings">${first.map(pick).join('')}${touch==='tap'?'<small>触碰即响适合专门敲击，会优先于同一触点的画线起音。想混合敲击和画线，请选识别后起音。</small>':''}${touch==='draw'?slider('threshold','距离阈值',.02,.16,.005)+slider('pitch','音高变化幅度',0,24,1):touch==='spread'?slider('s','聚散灵敏度',.4,3,.1):''}${rest.length?`<details><summary>更多表达方式</summary>${rest.map(pick).join('')}${touch==='draw'?slider('duration','离散音符时值（秒）',.08,.65,.01):''}<div id="touchControls"></div></details>`:''}</div>${mainBtn('返回试奏','panel.close();refreshTouchTrial()')}`)
  drawTouchControls()
}
function drawTouchControls(){
  const el=$('touchControls');if(!el)return
  const o=candidate.controls
  el.innerHTML=candidate.touch==='tap' ? `<p>${o.position===2?'按画布左、中、右分配音色，不识别具体手指。':'设备只报告固定值时使用统一力度；接触面积与时长不是压力。'}</p>`+(o.position===2?o.zones.map((v,i)=>`<label>${['左侧','中间','右侧'][i]} <select onchange="candidate.controls.zones[${i}]=+this.value">${tones.map((name,j)=>`<option value="${j}" ${v===j?'selected':''}>${name}</option>`).join('')}</select></label>`).join(''):'') : '<p>离散模式下停笔不再出音；静音/保持设置用于连续模式。</p>'
}
function keepTouch(){
  if(!attempt)return
  candidate.confirmed=true
  const key=ruleIdentity(candidate)
  rules=rules.filter(r=>ruleIdentity(r)!==key).concat(structuredClone(candidate))
  syncDraft(candidate);saveRules()
  if(draft) startPlaying();else mapping()
}
function togglePersonalRule(i){
  const r=rules[i];if(!r)return
  r.enabled=r.enabled===false
  syncDraft(r);saveRules();mapping()
}
function nameInstrument(){
  if(!rules.length)return toast('先建立一条映射')
  const name=prompt('为这套乐器命名并存为档案版本',instrumentName)
  if(!name?.trim())return
  instrumentName=name.trim().slice(0,42);saveRules();mapping()
}
function newInstrument(){
  if(rules.length&&!confirm('新建空白乐器？当前规则已保留在档案中。'))return
  rules=[];instrumentName='当前乐器';saveRules();mapping()
}
