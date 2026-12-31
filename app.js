const $ = (id) => document.getElementById(id)
const ui = $('ui'),
  panel = $('panel'),
  canvas = $('field'),
  ctx = canvas.getContext('2d')
const paths = {
  logo: 'M2 18v4 M6 13v14 M10 8v24 M14 12v16 M18 3v34 M22 8v24 M26 14v12 M30 10v20 M34 15v10 M38 18v4',
  sound: 'M3 9h4l5-5v16l-5-5H3Z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3Z M16 9l6 6m0-6-6 6',
  help: 'M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17v.3 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  create: 'M3 19 6 14 17 3q4-2 4 3L10 17Z M3 21q5-2 9 0t9-1',
  folder: 'M2 7q0-3 3-3h5l3 3h7q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z M3 11h18',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  finger:
    'M9 13V5a1.4 1.4 0 0 1 3 0v6-2a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v1q3-2 3 1 0 6-3 9H9l-6-8q0-3 3-1l3 3Z M4 9Q1 1 10 1 M14 2q3 1 3 4',
  air: 'M12 7a2.5 2.5 0 1 0-.1 0 M8 22v-9L2 8m20-4-6 9v9 M2 3q9 11 19-2',
  space: 'M10 2l10 4-6 16-10-4Z M10 18l1 .4 M3 4l-2 6m20 4-2 6',
}
const icon = (k) =>
  '<svg viewBox="0 0 ' + (k === 'logo' ? '40 40' : '24 24') + '"><path d="' + paths[k] + '"/></svg>'
const btn = (label, fn, c = '') =>
  '<button class="' + c + '" onclick="' + fn + '">' + label + '</button>'
const mainBtn = (label, fn) => btn(label, fn, 'primary')
const range = (fn, v, min = 0, max = 1, step = 0.01, label = '音量') =>
  `<input type="range" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${v}" oninput="${fn}">`
const volumeSlider = () => range('setVol(+this.value)', volume)
const pad = (n) => String(n).padStart(2, '0')
const stamp = (t) =>
  pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)) + '.' + (Math.floor(t * 10) % 10)
const clamp = (x) => Math.max(0, Math.min(1, x))
let page,
  mode = 0,
  target,
  clip = 0,
  record,
  playing = false,
  base = 0,
  pos = 0,
  cursor = 0,
  events = [],
  rules = [],
  history = [],
  candidate,
  attempt = false,
  muted = false,
  tipTimer,
  session = 0
let contacts = new Map(),
  trails = [],
  rings = [],
  particles = [],
  layers = [],
  layer,
  recording = false,
  loop = true,
  scale = true,
  snap = false,
  showLib = false
let db
const req = indexedDB.open('between', 1)
req.onupgradeneeded = () => req.result.createObjectStore('archive', { keyPath: 'id' })
req.onsuccess = () => {
  db = req.result
  db.transaction('archive').objectStore('archive').getAll().onsuccess = (e) => {
    history = e.target.result.reverse()
    for (let item of history) {
      if (item.rules)
        item.rules = item.rules.map((r) => ({
          ...ruleFor(r.k),
          confirmed: true,
          source: '历史版本',
          ...r,
        }))
      if (item.type === 'sense')
        item.edit ??= { a: 0, b: item.duration, style: 0, color: '#abe8e0', alpha: 0.85 }
    }
    const latest = history.find((r) => r.type === 'rules')
    rules = latest?.rules || []
    instrumentName = latest?.name || '当前乐器'
    if (page === 'archive') archive(activeTab)
    if (page === 'home') home()
  }
}
req.onerror = () => toast('本地存储不可用，仅本次有效')
function save(r) {
  r.id ??= Math.max(Date.now(), (history[0]?.id || 0) + 1)
  history = history.filter((x) => x.id !== r.id)
  history.unshift(r)
  if (!db) return toast('本次仅保存在内存中')
  db.transaction('archive', 'readwrite').objectStore('archive').put(r).onerror = () =>
    toast('设备存储不足，写入失败')
}
function saveRules() {
  save({ type: 'rules', schema: 2, name: instrumentName, rules: structuredClone(rules) })
}
function toast(s) {
  $('notice').textContent = s
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => ($('notice').textContent = ''), 3000)
}
function popup(s) {
  if (contacts.size) endContacts()
  panel.innerHTML = btn('关闭', 'panel.close()', 'plain') + s
  panel.showModal()
}
function setVol(v) {
  volume = v
  if (v) muted = false
  if (master) master.gain.value = v
  if ($('sound')) $('sound').innerHTML = icon(v ? 'sound' : 'mute')
}
function header(title = '', extra = '') {
  return `<header>${btn(icon('logo') + '声动之间', 'home()', 'brand')}<span>${title}</span><div class="row">${extra}<button class="round" id="sound" aria-label="声音" onclick="popup(volumeSlider())">${icon(volume ? 'sound' : 'mute')}</button><button class="round" aria-label="帮助" onclick="help()">${icon('help')}</button></div></header>`
}
function help() {
  popup(`<h2>听见你的动作</h2><p>基于具身认知的跨感官音乐感知与创作体验设计</p>选一种方式听 12 秒音乐，回看动作，再试奏并保留你喜欢的声音。也可以安静地听。</p>
 <p><i class="demo"></i> 随处轻敲一下</p><p><i class="demo" style="animation-name:slide"></i> 随意滑动画线</p><p><i class="demo" style="animation-name:spread;box-shadow:-12px 0 #adeadf"></i> 两指靠近或展开，电脑按 Shift 拖动</p>
 <p>空中模式请露出双肩和手腕。空间模式请轻转手机。感知记录自动保存在本机，创作时点录制，再点保存。</p>`)
}
let roundId,
  queue = [],
  gap = 0,
  deadlineGap = 0,
  extraHistory = false,
  quick = false,
  draft = null
function change(next) {
  if (page === 'create' && next === 'choose' && !quick) work.rules = structuredClone(instrument())
  demoPlaying = false
  touchPreview = false

  if (next === 'home' || next === 'archive') {
    if (draft && (draft.dirty || draft.layer?.length)) {
      const copy = structuredClone(draft.layers)
      if (draft.recording && draft.layer?.length) copy.push(draft.layer)
      if (copy.length)
        save({
          ...draft.work,
          type: 'work',
          layers: copy,
          mode: draft.mode,
          loop: draft.loop,
          duration: draft.loop ? 8 : Math.max(draft.pos, draft.work.duration || 0),
        })
    }
    draft = null
    quick = false
  }
  unlockIfNeeded(next)
  if (page === 'create' && ['map', 'choose', 'trial'].includes(next)) {
    endContacts()
    draft = { layers, layer, recording, playing, pos: now(), dirty, mode, work, loop }
    recording = dirty = false
  }
  group = null
  session++
  if (page === 'listen' && record && !gap && !history.includes(record)) finish(false)
  gap = 0
  if (page === 'create' && recording && !draft) commit()
  if (contacts.size || touchState.batch.length) endContacts()
  touchReset()
  if (page === 'create' && layers.length && dirty) saveWork()
  playing = recording = false
  pos = 0
  stopSound()
  contacts.clear()
  trails = []
  rings = []
  particles = []
  if (!['prepare', 'listen', 'create', 'trial'].includes(next)) disconnect()
  panel.close()
  page = next
  document.body.className = next
}
function unlockIfNeeded(next) {
  if (['trial', 'create', 'listen', 'review'].includes(next)) unlock()
}
function quickStart() {
  quick = true
  mode = 0
  compose()
}
function home() {
  change('home')
  ui.innerHTML =
    header() +
    `<div class="hero"><h1>声动之间</h1><p>音乐引发动作，动作创造音乐。</p></div>
 <div class="controls home">${mainBtn((rules.length ? '继续感知' : '开始感知') + ' ' + icon('arrow'), "choose('listen')")}${btn(icon('create') + (rules.length ? '自由创作' : '快速体验'), rules.length ? "choose('create')" : 'quickStart()')}${btn(
   icon('folder') + '我的感官档案',
   'archive()',
 )}</div>
 <div class="foot"><span><i class="dot"></i>触碰或移动，唤醒粒子</span>${btn(icon('full') + ' 全屏', 'fullscreen()', 'plain')}</div>`
}
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else if (document.documentElement.requestFullscreen)
    document.documentElement.requestFullscreen().catch(() => toast('请使用浏览器全屏'))
  else toast('此设备可添加至主屏幕体验')
}
const modes = ['指尖感知', '空中感知', '空间感知']
function choose(to) {
  change('choose')
  target = to
  let rec = Math.min(innerWidth, innerHeight) < 560 && window.DeviceOrientationEvent ? 2 : 0
  ui.innerHTML =
    header() +
    `<div class="center"><h2>选择感知方式</h2><div class="modes">${modes.map((m, i) => btn(icon(['finger', 'air', 'space'][i]) + m + '<small>' + ['让手指在屏幕上自由活动。', '让身体自然地跟随音乐。', '轻轻转动手中的设备。'][i] + '</small><small>' + (i === 1 && !navigator.mediaDevices ? '摄像头不可用，可选指尖' : i === 2 && !window.DeviceOrientationEvent ? '方向传感器不可用' : i === rec ? '当前设备推荐' : '') + '</small>', 'enter(' + i + ')', i === rec ? 'active' : '')).join('')}</div>${to === 'listen' ? btn('自主选择音乐', 'pickClip()', 'primary') + '<p id=selection>默认 · 四段连听，每段 12 秒</p>' : btn('编辑个人映射', 'mapping()')}</div>`
  selectedTrack = null
  queue = [0, 1, 2, 3]
}
let selectedTrack = null
function selectTrack(indices, track = null) {
  queue = indices
  selectedTrack = track
  $('selection').textContent = (track?.title || (indices.length === 4 ? '四段连听' : clips[indices[0]])) + ' · 请在上方选择感知方式'
  panel.close()
}
function pickClip() {
  popup(`<h2>自主选择音乐</h2>
    <p>内置片段 · 每段 12 秒</p>
    <div class="row">${btn('四段连听','selectTrack([0,1,2,3])')}
    ${clips.map((name,i)=>btn(name,'selectTrack(['+i+'])')).join('')}</div>
    <h3>本地音乐</h3><p>选取开头 12 秒，音频片段随档案保存在此浏览器。</p>
    <input type="file" accept="audio/*" onchange="loadTrack(this)">
    <p id="loadStatus" role="status"></p>
    <h3>跟随其他播放器</h3>
    <p>在 QQ 音乐或网易云音乐中播放喜欢的歌，再回到这里记录 30 秒动作。回看时仅播放轨迹，音乐需自行控制。</p>
    <input id="songTitle" maxlength="60" placeholder="歌曲名（选填）">
    ${btn('使用外部播放','externalTrack()')}`)
}
function externalTrack() {
  selectTrack([-2], {title:$('songTitle').value.trim() || '外部播放', seconds:30})
}
async function loadTrack(input) {
  const file = input.files[0]
  if (!file) return
  const status = $('loadStatus')
  status.textContent = '正在读取音频…'
  input.disabled = true
  try {
    unlock()
    const decoded = await audio.decodeAudioData(await file.arrayBuffer())
    if (!panel.open || !input.isConnected) return
    if (decoded.duration < 1) throw Error()
    const length = Math.min(decoded.length, decoded.sampleRate * 12)
    const channels = Array.from({length:Math.min(2,decoded.numberOfChannels)}, (_,i)=>decoded.getChannelData(i).slice(0,length))
    selectTrack([-1], {title:file.name, seconds:length/decoded.sampleRate, channels, rate:decoded.sampleRate})
  } catch {
    status.textContent = '无法读取，请换用可播放的 MP3 或 WAV（至少 1 秒）'
  } finally {
    input.disabled = false
    input.value = ''
  }
}
function clipTitle(item = {}) {
  return escText(item.track?.title || clips[item.clip] || '自选音乐')
}
function launch() {
  if (draft && target === 'create') {
    draft.mode = mode
    return startPlaying()
  }
  if (target === 'listen') {
    change('prepare')
    ui.innerHTML =
      header(modes[mode]) + (selectedTrack ? '<div class=trackName>' + escText(selectedTrack.title) + ' · ' + Math.ceil(selectedTrack.seconds) + ' 秒' + (queue[0] === -2 ? ' · 请先启动外部播放器' : '') + '</div>' : '') +
      hint('不用懂音乐，也不用会画画。<br>听着音乐，随自己的感觉就好。') +
      '<div class="controls">' +
      mainBtn('准备好了', 'beginRound()') +
      btn('返回', 'choose(target)') +
      '</div>'
  } else if (target === 'trial') trial()
  else if (!rules.length) mapping()
  else compose()
}
function beginRound() {
  if (page !== 'prepare') return
  roundId = crypto.randomUUID()
  extraHistory = false
  clip = queue[0]
  listen()
}
function device() {
  if (page === 'trial')
    return mode ? btn('校准', 'calibrate()') + '<small id="status">等待跟踪</small>' : ''
  return (
    btn(modes[mode], page === 'listen' ? "choose('listen')" : 'choose(page)', 'plain') +
    (mode ? btn('校准', 'calibrate()') + '<small id="status">等待跟踪</small>' : '')
  )
}
function hint(s) {
  return '<div class="hint" id="hint">' + s + '</div>'
}
function now() {
  if (gap) return record.duration
  return playing ? audio.currentTime - base : pos
}
function listen() {
  group = null
  change('listen')
  lastTap = lastMove = -1
  group = null
  record = {
    type: 'sense',
    sessionId: roundId,
    clip,
    mode,
    data: [],
    track: selectedTrack,
    duration: selectedTrack?.seconds ?? 12,
    edit: { color: '#abe8e0', alpha: 0.85, style: 0, a: 0, b: selectedTrack?.seconds ?? 12 },
  }
  ui.innerHTML =
    header('感知 ' + (queue.indexOf(clip) + 1) + ' / ' + queue.length, device()) +
    hint('不用懂音乐，也不用会画画。<br>听着音乐，随自己的感觉就好。') +
    `<div class="bar">${btn('退出', 'leaveRound()')}${btn('重录本段', 'restart()')}<button class="primary" id="toggle" onclick="pause()">暂停</button><span id="time"></span>${queue.length > 1 ? btn('下一段', 'advance()') : ''}${btn('结束并回看', 'finish(true)')}${btn('可以怎么玩？', 'help()', 'plain')} ♪ ${volumeSlider()}</div>`
  pos = 0
  resume()
}
function resume() {
  unlock()
  playing = true
  base = audio.currentTime - pos
  if (page === 'create' && pos > 0) {
    let sustained = new Map()
    for (let n of events.slice(0, cursor)) {
      if (n.action === 'move') sustained.set(n.id, n)
      if (n.action === 'end') sustained.delete(n.id)
    }
    for (let n of sustained.values()) playNote({ ...n, id: 'replay-' + n.id })
  }
  if (page === 'listen' || page === 'review') music(record.clip, pos, record.track)
  if ($('toggle')) $('toggle').textContent = '暂停'
}
function pause() {
  if (gap) {
    if (playing) gap = Math.max(0.001, deadlineGap - audio.currentTime)
    else deadlineGap = audio.currentTime + gap
    playing = !playing
    $('toggle').textContent = playing ? '暂停' : '继续'
    return
  }
  if (!playing) {
    if (pos >= (page === 'review' && !raw ? record.edit.b : duration())) return restart()
    return resume()
  }
  endContacts()
  pos = now()
  playing = false
  stopSound()
  if ($('toggle')) $('toggle').textContent = '继续'
}
function restart() {
  if (page === 'listen') {
    const previous = record.id
    if (!gap) {
      stopSound()
      contacts.clear()
      record.data = []
      trails = []
      rings = []
      group = null
      lastTap = lastMove = -1
      pos = 0
      $('hint').style.opacity = 1
      return resume()
    }
    listen()
    record.id = previous
  } else seek(raw ? 0 : record.edit.a, true)
}
function leaveRound() {
  if (!gap && now() > 0.5) {
    if (playing) pause()
    popup('<h2>保留这段感知？</h2>' + mainBtn('保存并回看','panel.close();finish(true)') + btn('放弃本段','panel.close();home()'))
  } else home()
}
function advance() {
  if (page !== 'listen') return
  if (!gap && now() < 0.15) return toast('请先感知片刻再切换')
  if (!gap) finish(false)
  let next = queue[queue.indexOf(clip) + 1]
  if (next == null) return review(record)
  if (gap) {
    clip = next
    return listen()
  }
  pos = record.duration
  gap = 2.4
  deadlineGap = audio.currentTime + gap
  playing = true
  base = audio.currentTime - record.duration
  $('hint').style.opacity = 1
  $('toggle').textContent = '暂停'
  $('hint').textContent = '稍作停留，下一段即将开始'
}
function finish(open) {
  if (open && !gap && now() < 0.15) return toast('请先感知片刻再保存')
  if (gap) {
    if (open) review(record)
    return
  }
  endContacts()
  record.duration = Math.min(record.duration, now())
  record.edit.b = record.duration
  playing = false
  stopSound()
  record.data = record.data.filter((e) => e.t <= record.duration + 0.05)
  save(record)
  if (open) review(record)
}
function duration() {
  return page === 'listen'
    ? record.duration
    : page === 'review'
      ? record.duration
      : loop
        ? 8
        : recording
          ? Infinity
          : work.duration || 8
}
function review(r) {
  change('review')
  roundId = r.sessionId
  raw = false
  record = r
  events = r.data
  ui.innerHTML =
    header('发现你的感知', btn('查看档案', 'archive()') + btn('编辑轨迹', 'editView()')) +
    `<div class="clips"><small>${db ? '已归档' : '本次临时记录'} · ${new Date(r.id).toLocaleString()}</small>${collection()
      .map((x) =>
        btn(clipTitle(x), 'review(history[' + history.indexOf(x) + '])', x === r ? 'active' : ''),
      )
      .join('')}</div>
    <div class="dock"><div class="row">${findings(r)
      .map((a) => btn(a.text, 'focusAt(' + a.t + ')', 'insight'))
      .join('')}</div>
    <div class="row">${btn('重播', 'restart()')}<button id="toggle" onclick="pause()">暂停</button><input type="range" id="seek" class="seek" min="0" max="${r.duration}" step=".01" oninput="seek(+this.value,playing)"><span id="time"></span>${volumeSlider()}</div>
    <div class="row">${['原始回放', '感知轨迹', '感知粒子'].map((n, i) => btn(n, 'raw=' + !i + ';document.getElementById(&quot;seek&quot;).dataset.full=' + (i === 1 ? 1 : 0) + ';record.edit.style=' + (i === 2 ? 3 : 0) + ';restart()')).join('')}${btn('重新感知', "choose('listen')")}${mainBtn('建立我的感官乐器', 'mapping()')}</div></div>`
  seek(record.edit.a, true)
}
function seek(t, run) {
  if (page==='create' && contacts.size) endContacts()
  stopSound()
  trails = []
  rings = []
  pos = t
  cursor = 0
  playing = false
  if ($('toggle')) $('toggle').textContent = run ? '暂停' : '继续'
  if (page === 'create' && run && t > 0) {
    const sustained = new Map()
    while (cursor < events.length && events[cursor].t < t) {
      let n = events[cursor++]
      if (n.action === 'move') sustained.set(n.id, n)
      if (n.action === 'end') sustained.delete(n.id)
    }
    for (let n of sustained.values()) playNote({ ...n, id: 'replay-' + n.id })
  }
  if (page === 'review') {
    while (cursor < events.length && events[cursor].t <= t) visual(events[cursor++])
  }
  if (run) resume()
}
function editView() {
  let e = record.edit
  popup(`<h2>感官片段</h2><p>原始记录保留全部坐标与时间。滑动时间轴查看动作。</p>
 <select id="viewStyle">${['完整轨迹', '敲击分布', '速度与停顿', '流动粒子'].map((s, i) => '<option ' + (i === e.style ? 'selected' : '') + '>' + s + '</option>').join('')}</select>
 <input type="color" id="color" value="${e.color}"> 透明度 ${range('', e.alpha, 0.1)}
 <p>保留区间（秒）</p><input id="a" type="number" step=".1" value="${e.a}"> 至 <input id="b" type="number" step=".1" value="${e.b}">
 <div class="row">${mainBtn('保存并预览', 'applyEdit()')}${btn('回放原始记录', 'original()')}</div><small>速度视图中线条越粗越快，空隙表示停顿。推荐使用保留区间。</small>`)
}
let raw = false
function original() {
  raw = true
  panel.close()
  restart()
}
function applyEdit() {
  let a = +$('a').value,
    b = +$('b').value
  if (!(a >= 0 && a < b && b <= record.duration)) return alert('请检查起止时间')
  record.edit = {
    a,
    b,
    color: $('color').value,
    style: $('viewStyle').selectedIndex,
    alpha: +panel.querySelector('[type=range]').value,
  }
  raw = false
  if (db) db.transaction('archive', 'readwrite').objectStore('archive').put(record)
  panel.close()
  seek(a, true)
}
let lastTap = -1,
  lastMove = -1,
  group,
  trialTime,
  origin
function measure() {
  let p = [...contacts.values()].filter((c) => c.src === 0)
  if (p.length < 2) return null
  let xs = p.map((c) => c.x),
    ys = p.map((c) => c.y),
    sum = 0
  for (let i = 1; i < p.length; i++)
    for (let j = 0; j < i; j++) sum += Math.hypot((xs[i] - xs[j]) * W, (ys[i] - ys[j]) * H)
  return {
    dist: (sum * 2) / (p.length * (p.length - 1)) / Math.min(W, H),
    area: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)),
  }
}
// Coordinates are relative to the canvas. Times are seconds on the audio clock.
function input(id, op, x, y, src = 0, value = 0, meta = null) {
  if ((page === 'listen' && gap) || (page === 'create' && recording && !playing && op !== 'up')) return
  if (
    !['listen', 'trial', 'create'].includes(page) ||
    (page === 'listen' && (!playing || gap)) ||
    panel.open
  )
    return
  if (page==='trial' && candidate?.version===2 && op==='down' && touchPreview) refreshTouchTrial()
  let t = page === 'listen' ? Math.min(record.duration, now()) : audio.currentTime - origin
  let c = contacts.get(id)
  if (op === 'down') {
    if (c) return
    c = { id, x, y, src, start: t, t, path: 0, angle: 0, dir: 0, last: t, active: new Set() }
    contacts.set(id, c)
    if ($('hint') && !src) $('hint').style.opacity = 0
  } else if (!c) return
  let dx = (x - c.x) * W,
    dy = (y - c.y) * H,
    d = Math.hypot(dx, dy),
    dt = t - c.t,
    dir = d ? Math.atan2(dy, dx) : c.dir
  if (op === 'move' && (src ? (d < 1.2 && src !== 10) : (d === 0 && !meta))) return
  let turn = c.path && d ? Math.atan2(Math.sin(dir - c.dir), Math.cos(dir - c.dir)) : 0
  c.angle += turn
  c.path += d
  c.begin ??= [x, y]
  let e = {
    id,
    op,
    x,
    y,
    t,
    src,
    count: src ? null : contacts.size,
    start: c.start,
    clip,
    path: c.path,
    acceleration: dt > 0 ? (d / dt - (c.speed || 0)) / dt : null,
    amplitude: Math.hypot(x - c.begin[0], y - c.begin[1]),
    tilt: src === 8 ? offsets.tilt : null,
    shake: src === 9 ? offsets.shake : null,
    duration: t - c.start,
    speed: d / Math.max(0.001, dt),
    dir,
    curve: turn / Math.max(1, d),
    pause: Math.max(0, t - c.last - 0.08),
    value,
  }
  if (op === 'down' && !src) {
    e.interval = lastTap < 0 ? null : t - lastTap
    e.pause = lastMove < 0 ? t : t - lastMove
    lastTap = t
    c.interval = e.interval
  }
  if (d) c.last = t
  lastMove = t
  Object.assign(c, { x, y, t, dir, speed: e.speed })
  if (!src) touchRead(e,c,meta)
  let m = !src && measure()
  if (m) {
    if (op === 'down' || !group)
      group = { ...m, t, points: [...contacts.values()].map((p) => [p.x, p.y]) }
    let delta = m.dist - group.dist
    const spreadStep = c.lastSpread ? (m.dist-c.lastSpread.dist)/Math.max(.001,t-c.lastSpread.t) : 0
    c.lastSpread={dist:m.dist,t}
    Object.assign(e, m, { spread: delta / Math.max(0.01, t - group.t), spreadStep })
    let vectors = [...contacts.values()].map((p, i) => [
      (p.x - group.points[i][0]) * W,
      (p.y - group.points[i][1]) * H,
    ])
    let opposing = vectors.some(([u, v], i) =>
      vectors.slice(i + 1).some(([a, b]) => u * a + v * b < -12),
    )
    e.translation=!opposing && vectors.every(([u,v])=>Math.hypot(u,v)>4) && Math.abs(delta)<.038
    if (Math.abs(delta) > 0.038 && Math.abs(delta) > group.dist * 0.12 && opposing) {
      e.kind = 3
      contacts.forEach((p) => {
        p.pinch = true
        p.spread = e.spread
        endVoice(p, 1)
        endVoice(p, 2)
      })
      group = { ...m, t, points: [...contacts.values()].map((p) => [p.x, p.y]) }
    } else if (c.pinch && d) e.kind = 3
  }
  if (m && op === 'move' && !c.pinch && !src) {
    let fingers = [...contacts.values()]
    let moving = fingers.filter((p) => p.path > 4)
    if (moving.length < 2 && t - Math.max(...fingers.map((p) => p.start)) < 0.085) {
      emit(e, c)
      return
    }
  }
  if (src && op === 'move') e.kind = src
  if (!src && !c.pinch && op !== 'cancel') {
    if (op === 'up' && !c.held && c.path < 14 / recognition && e.duration < 0.36) e.kind = 0
    else if (c.path >= 14 / recognition && d) {
      endVoice(c, 2)
      e.kind = Math.abs(c.angle) > 5.1 && c.path > 90 ? 4 : 1
      if (c.circle || e.kind === 4) {
        c.circle = true
        e.kind = 4
        endVoice(c, 1)
      }
    }
  }
  if (!src) touchPerformance(e,c)
  if (op === 'up' || op === 'cancel') {
    if (op === 'up' && !src && (c.pinch || c.touchPinch)) e.pinchRelease=true
    // Release once even if the last pointer event carries a nonzero delta.
    if (op === 'cancel' || c.held || e.kind !== 0) e.kind = undefined
    if (op === 'up' && !src && !c.pinch && !c.held && c.path < 14 / recognition && e.duration >= 0.36) {
      hold(c)
      e.kind = undefined
    }
    for (let k of c.active) endVoice(c, k)
    contacts.delete(id)
    group = null
    if (contacts.size < 2) contacts.forEach((p) => { endVoice(p, 3); touchEnd(p,'spread') })
  }
  emit(e, c)
}
function endContacts() {
  for (let p of [...contacts.values()]) input(p.id, 'up', p.x, p.y, p.src)
  if (audio && touchState.batch.length) touchFlush(true)
  for (const p of contacts.values()) touchEnd(p)
  contacts.clear()
  group = null
}
function emit(e, c) {
  if (e.kind != null && $('hint')) $('hint').style.opacity = 0
  if (page === 'listen') {
    e.start = c.start
    e.sessionId = roundId
    e.src ??= c.src
    e.path ??= c.path
    e.count ??= c.src ? null : contacts.size
    if (e.kind === 0 && c.first) {
      e.interval = c.first.interval
      e.touchedAt = c.first.t
    }
    e.interval = c.interval
    e.clip = clip
    if (e.op === 'down') c.first = e
    if (e.op === 'up' || e.op === 'cancel') {
      e.end = e.t
      if (c.first) {
        c.first.end = e.t
        c.first.classification = e.op === 'cancel' ? null : (e.kind ?? c.lastKind)
      }
    }
    if (e.kind != null) c.lastKind = e.kind
    if (e.kind === 0) e.beatTime = c.start
    record.data.push(e)
  }
  visual(e)
  if (e.kind == null || page === 'listen') return
  if (page === 'trial' && c.id !== 'example' && demoPlaying) {
    session++
    stopSound()
    demoPlaying = false
  }
  if (!e.src && e.kind === 2 && e.op === 'up') return
  if (
    page === 'trial' &&
    c.id !== 'example' &&
    candidate.k === e.kind &&
    attempt &&
    candidate.example.length < 300 &&
    e.op === 'up'
  )
    candidate.example.push(e)
  e.interval ??= c.interval
  let r =
    page === 'trial'
      ? e.kind === candidate.k
        ? candidate
        : null
      : instrument().find((a) => a.k === e.kind && a.version!==2 && a.enabled!==false)
  if (r?.version===2 || (!e.src && touchActive().some(a=>a.k===e.kind || ([1,4].includes(e.kind) && a.touch==='draw') || (e.kind===2&&a.touch==='tap') || (a.touch==='tap'&&a.controls.entry&&c.tapSent)))) return
  if (!r) {
    if (page === 'create' && $('missing'))
      $('missing').innerHTML = btn('为' + kinds[e.kind] + '添加声音', 'tryRule(' + e.kind + ')')
    return
  }
  if (page === 'trial') {
    if (c.id !== 'example') {
      if (!attempt) candidate.example = []
      if (candidate.example.length < 300) candidate.example.push(e)
    }
    attempt = true
    $('keep').disabled = false
    $('feedback').textContent = kinds[r.k] + ' · ' + tones[r.v] + ' · ' + inputs[r.input] + ' → ' + outputs[r.output] + (r.reverse?' ↘':' ↗')
  }
  let n = interpret({ ...ruleFor(r.k), ...r }, e, c.id)
  if (c.id==='example' && e.op==='up' && n.action==='move')endVoice(c,r.k)
  if (n.action === 'move' && e.op !== 'up') c.active.add(r.k)
  if (n.action === 'move' && e.op === 'up') return
  soundEvent(n)
}
function endVoice(c, k) {
  if (c.active.delete(k)) soundEvent({ id: c.id + '-' + k, action: 'end', x: c.x, y: c.y })
}
function soundEvent(n, at) {
  if (recording) {
    n.t = Math.max(0, at ?? now())
    if (loop && snap && n.action === 'hit' && (!n.id.startsWith('touch-') || n.k===0)) n.t = Math.min(7.75, Math.round(n.t * 4) / 4)
    if (loop) n.t = Math.max(0, Math.min(7.999, n.t))
    if (n.action === 'move' && layer.length) {
      const prev = layer.at(-1)
      if (
        prev.id === n.id &&
        prev.action === 'move' &&
        n.t - prev.t < 0.008 &&
        layer.at(-2)?.id === n.id
      )
        layer.pop()
    }
    layer.push(n)
  }
  playNote(n)
}
function pointer(e, op) {
  if (page === 'home') {
    mouse = { x: e.clientX, y: e.clientY, t: performance.now() }
    if (op === 'down') rings.push({ x: e.clientX / W, y: e.clientY / H, born: performance.now() })
  }
  if (mode || !['listen', 'trial', 'create'].includes(page)) return
  let x = clamp(e.clientX / W),
    y = clamp(e.clientY / H)
  if (op === 'down') {
    canvas.setPointerCapture(e.pointerId)
    if (['trial', 'listen', 'create'].includes(page)) unlock()
  }
  if (e.shiftKey && e.pointerType === 'mouse' && op === 'down') input(-1, 'down', 1 - x, 1 - y)
  if (contacts.has(-1)) input(-1, op, 1 - x, 1 - y)
  input(e.pointerId, op, x, y, 0, 0, e)
}
canvas.onpointerdown = (e) => pointer(e, 'down')
canvas.onpointermove = (e) => pointer(e, 'move')
canvas.onpointerup = (e) => pointer(e, 'up')
canvas.onpointercancel = (e) => pointer(e, 'cancel')
canvas.onlostpointercapture = (e) => { if (contacts.has(e.pointerId)) pointer(e,'cancel') }
// Count distinct musical windows, so a dense pointer stream cannot vote repeatedly.

function library() {
  return rules
    .map(
      (r, i) =>
        `<article class="row"><canvas width="60" height="40" data-k="${r.k}"></canvas>${escText(ruleLabel(r))}${r.enabled===false?' · 已停用':''}${r.version===2?`<small>${escText(r.source||'手动建立')}</small>`:''}${btn('修改', r.version===2?`tryTouch('${r.touch}',-1,true)`:`tryRule(${r.k})`)}${btn(r.enabled===false?'启用':'停用',`togglePersonalRule(${i})`,'plain')}${btn('删除', `removeRule(${i})`, 'plain')}</article>`,
    )
    .join('')
}
function removeRule(i) {
  if (draft) draft.work.rules = draft.work.rules.filter((r) => ruleIdentity(r) !== ruleIdentity(rules[i]))
  rules.splice(i, 1)
  saveRules()
  mapping()
}

var demoPlaying = false
let work = {},
  activeTab = 0,
  dirty = false
function compose() {
  change('create')
  dirty = false
  work = { rules: structuredClone(quick ? ['tap','draw','spread'].map(type=>({...touchRule(type),confirmed:true,source:'快速体验临时规则'})) : rules) }
  loop = true
  origin = audio.currentTime
  layers = []
  showLib = false
  pos = 0
  drawStudio()
}
function instrument() {
  return work.rules || rules
}
function drawStudio() {
  ui.innerHTML =
    header(mainBtn(loop ? '循环创作 ⇄' : '自由演奏 ⇄', 'toggleMode()'), device()) +
    hint('这一刻，音乐由你开始。') +
    `<div class="dock"><div class="row" id="missing"></div><small>我的乐器 · ${
      instrument()
        .filter(r=>r.enabled!==false).map((r) => r.version===2?touchNames[r.touch]:kinds[r.k])
        .join('、') || '添加动作'
    }</small>
 <div class="row">${btn('动作库', 'lib()')}${mainBtn(recording ? '完成' : '● 录制', 'rec()')}${recording ? btn(playing ? '暂停' : '继续', 'studioPause()') : btn(playing ? '暂停' : '回放', 'playWork()')}<span id="time"></span>${btn('图层 ' + layers.length, 'layerView()')}${btn('保存作品', 'saveWork()')}${btn('设置', 'settings()')}</div></div><aside hidden id="libraryPanel"></aside>`
  if (layers.length) $('hint').style.opacity = 0
}
function layerView() {
  popup(
    '<h2>我的图层</h2>' +
      layers
        .map(
          (l, i) =>
            '<article>第 ' +
            (i + 1) +
            ' 层 ' +
            btn(l.mute ? '取消静音' : '静音', 'updateLayer(' + i + ',0)') +
            btn(l.solo ? '取消独奏' : '独奏', 'updateLayer(' + i + ',1)') +
            range('layers[' + i + '].vol=+this.value;dirty=true;refreshMix()', l.vol ?? 1) +
            btn('删除', 'updateLayer(' + i + ',2)') +
            '</article>',
        )
        .join('') +
      btn('撤销上一层', 'undo(false);layerView()') +
      btn('清空', 'if(confirm(&quot;清空所有图层？&quot;))undo(true);layerView()'),
  )
}
function updateLayer(i, action) {
  let l = layers[i]
  if (action === 2) layers.splice(i, 1)
  else if (action) l.solo = !l.solo
  else l.mute = !l.mute
  dirty = true
  refreshMix()
  layerView()
}
function refreshMix() {
  if (playing && !recording) {
    events = mix()
    seek(0, true)
  }
  drawStudio()
}
function mix(ls = layers) {
  return ls
    .flatMap((l, i) =>
      l.mute || (ls.some((x) => x.solo) && !l.solo)
        ? []
        : l.map((e) => ({ ...e, id: i + '-' + e.id, gain: (e.gain ?? 1) * (l.vol ?? 1) })),
    )
    .sort((a, b) => a.t - b.t)
}
function settings() {
  if (recording) return toast('请先完成当前录制')
  popup(
    `<h2>演奏辅助</h2><p>每一层录制 8 秒，再次录制可叠加。节奏吸附在回放时生效。</p>${[
      ['循环创作 · 每层 8 秒（关闭后自由录制）', 'loop', loop],
      ['柔和音阶', 'scale', scale],
      ['敲击吸附到最近的 ¼ 秒', 'snap', snap],
    ]
      .map(
        ([l, k, v]) =>
          '<p><label><input type="checkbox" ' +
          (v ? 'checked' : '') +
          ' onchange="' +
          k +
          '=this.checked;drawStudio()"> ' +
          l +
          '</label></p>',
      )
      .join('')}音量 ${volumeSlider()}${btn('动作识别灵敏度', 'resetInputSensitivity()')}`,
  )
}
function toggleMode() {
  if (recording) return toast('完成这一层后可切换模式')
  if (playing) seek(0, false)
  loop = !loop
  dirty = true
  drawStudio()
}
function lib() {
  let box = $('libraryPanel')
  box.hidden = !box.hidden
  box.innerHTML =
    btn('收起', 'lib()') +
    instrument()
      .map(
        (r) =>
          '<article><canvas width="90" height="44" data-k="' +
          r.k +
          '"></canvas>' +
          escText(ruleLabel(r)) + (r.enabled===false?' · 已停用':'') +
          btn('调整', r.version===2?`tryTouch('${r.touch}',-1,true)`:`tryRule(${r.k})`) +
          '</article>',
      )
      .join('') +
    btn('添加动作', 'mapping()')
}
function rec() {
  if (recording) return commit()
  unlock()
  endContacts()
  events = mix()
  seek(0, true)
  recording = true
  layer = []
  drawStudio()
}
function commit() {
  if (!recording) return
  endContacts()
  recording = false
  let time=now()
  if (layer.length) {
    work.duration = Math.max(work.duration || 0, time, ...layer.slice(-8).map(e=>e.t+.01))
    layers.push(layer)
    dirty = true
  }
  seek(0, false)
  drawStudio()
  toast(layer.length ? '已录制 ' + layers.length + ' 层' : '试试动作库里有声音的动作')
}
function playWork() {
  if (recording) commit()
  if (playing) {
    studioPause()
    return
  }
  if (!layers.length) return toast('请先录制一层')
  events = mix()
  seek(pos >= duration() ? 0 : pos, true)
  drawStudio()
}
function undo(all) {
  if (recording) commit()
  seek(0, false)
  if (all) layers = []
  else layers.pop()
  dirty = true
  toast('剩余 ' + layers.length + ' 层')
}
function saveWork() {
  if (!layers.length && recording && !layer.length) return toast('试试我的乐器中已设置的动作')

  if (recording) commit()
  if (!layers.length) return toast('先录下一段有声音的动作')
  work.name ||= '即兴 · ' + new Date().toLocaleTimeString()
  work = {
    ...work,
    type: 'work',
    layers: structuredClone(layers),
    mode,
    loop,
    duration: loop ? 8 : work.duration || 8,
  }
  save(work)
  dirty = false
  toast('作品已保存')
}
function download(obj, name) {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function exchange() {
  if (rules.length)
    download(
      rules.map(({ example, sample, ...r }) => r),
      '声动映射',
    )
  else toast('先保存一条映射')
}
async function receive(file) {
  if (!file) return
  try {
    let list = JSON.parse(await file.text())
    if (!Array.isArray(list) || !list.length || list.length > 24) throw Error()
    const imported = list.map(touchImport)
    const ids = new Set(imported.map(ruleIdentity))
    if (ids.size !== imported.length) throw Error('duplicate')
    if (confirm('使用这份映射？当前规则可从档案恢复。')) {
      rules = imported
      saveRules()
      mapping()
    }
  } catch {
    toast('映射格式无效')
  }
}

function exportData(i) {
  let { clip, data, mode, duration, edit } = history[i]
  download({ clip, mode, duration, data, edit }, '匿名动作')
}
function restore(i) {
  instrumentName = history[i].name || '当前乐器'
  rules = structuredClone(history[i].rules)
  if (draft) draft.work.rules=structuredClone(rules)
  saveRules()
  mapping()
}
function openWork(i) {
  quick = false
  unlock()
  mode = 0
  compose()
  work = structuredClone(history[i])
  work.rules = (work.rules||[]).map(rule=>rule.version===2 ? touchImport(rule) : ({...ruleFor(rule.k),...rule}))
  work.rules ??= []
  layers = work.layers
  loop = work.loop ?? true
  work.duration ??= 8
  drawStudio()
  playWork()
}
function del(i) {
  if (!confirm('删除这条本机记录？')) return
  let [r] = history.splice(i, 1)
  if (db) db.transaction('archive', 'readwrite').objectStore('archive').delete(r.id)
  if (r === record)
    record = history.find((x) => x.type === 'sense' && x.sessionId === r.sessionId) || null
  if (r.type === 'rules') {
    const latest=history.find(x=>x.type==='rules')
    rules=structuredClone(latest?.rules||[]);instrumentName=latest?.name||'当前乐器'
  }
  archive(activeTab)
}
function compare(i) {
  let arr = history.filter((r) => r.type === "sense" && r.clip === history[i].clip && r.track?.title === history[i].track?.title)
  if (arr.length < 2) return toast('再次感知同一段后即可比较')
  popup(
    '<h2>' +
      clipTitle(history[i]) +
      '</h2>' +
      arr
        .map(
          (r) =>
            '<article>' +
            new Date(r.id).toLocaleString() +
            ' · ' +
            stats(r) +
            ' · ' +
            r.duration.toFixed(1) +
            ' 秒<br><canvas width="300" height="110" style="max-width:100%" data-id="' +
            r.id +
            '"></canvas><br>轻敲 ' +
            r.data.filter((e) => e.kind === 0).length +
            ' 次 · ' +
            btn('回放', 'review(history[' + history.indexOf(r) + '])') +
            '</article>',
        )
        .join(''),
  )
}
let connected = false,
  stream,
  detector,
  hands,
  video,
  offsets = {},
  sensitivity = 1,
  deadline,
  lastFrame = 0,
  lastSensor = 0
function disconnect() {
  offsets = {}
  connected = false
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  window.removeEventListener('deviceorientation', tilt)
  window.removeEventListener('devicemotion', shake)
  clearTimeout(deadline)
}
function calibrate() {
  endContacts()
  offsets = {}
  toast('已重新校准')
}
function failed(msg) {
  change('choose')
  choose(target)
  popup(
    '<h2>切换体验方式</h2><p>' +
      msg +
      '。请检查浏览器权限，使用 HTTPS 或 localhost。</p>' +
      mainBtn('改用指尖', 'enter(0)'),
  )
}
async function enter(i) {
  if (i === 1 && location.protocol === 'file:') return failed('请运行 npm start 使用摄像头')
  unlock()
  disconnect()
  mode = i
  if (target === 'trial') {
    let k = candidate.k
    let required = k < 5 ? 0 : [8, 9].includes(k) ? 2 : 1
    if (i !== required) {
      mapping()
      toast('请选择适合' + modes[i] + '的动作')
      return
    }
  }
  if (!i) {
    session++
    return launch()
  }
  if (i === 1 && !navigator.mediaDevices?.getUserMedia) return failed('当前设备无法启用摄像头')
  if (i === 2 && !window.DeviceOrientationEvent) return failed('当前设备无法读取方向')
  let current = ++session
  offsets = {}
  popup(
    '<h2>' +
      modes[i] +
      '</h2><p>' +
      (i === 1
        ? '开启摄像头后，本机识别手掌、头部和双肩。根据指尖到腕部的距离估计手指开合，不保存视频。'
        : '请手持手机保持舒适角度，允许读取方向和运动。') +
      '</p>灵敏度 ' +
      range('sensitivity=+this.value', sensitivity, 0.3, 3, 0.1, '跟踪灵敏度') +
      '<div class="row">' +
      mainBtn('授权并开始', 'authorize(' + current + ')') +
      btn('改用指尖', 'enter(0)') +
      '</div>',
  )
}
panel.addEventListener('cancel', () => {
  if (page === 'choose') {
    session++
    disconnect()
  }
})
async function authorize(token) {
  panel.innerHTML = '<p>正在连接设备…</p>' + btn('改用指尖', 'enter(0)')
  try {
    if (mode === 1) {
      if (location.protocol === 'file:') return failed('请使用完整版启动摄像头')
      let media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640 },
        audio: false,
      })
      if (token !== session) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream = media
      video = document.createElement('video')
      video.muted = video.playsInline = true
      video.srcObject = stream
      await video.play()
      if (!detector) {
        let { FilesetResolver, PoseLandmarker, HandLandmarker } = await import(
          './node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'
        )
        let files = await FilesetResolver.forVisionTasks('./node_modules/@mediapipe/tasks-vision/wasm')
        hands = await HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: 'hand.task' },
          runningMode: 'VIDEO',
          numHands: 2,
        })
        detector = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: 'pose.task' },
          runningMode: 'VIDEO',
        })
      }
    } else {
      if (!window.DeviceOrientationEvent) throw Error()
      let grants = await Promise.all(
        [window.DeviceOrientationEvent, window.DeviceMotionEvent].map((d) => d?.requestPermission?.()),
      )
      if (grants[0] === 'denied') throw Error()
      if (token !== session) return
      window.addEventListener('deviceorientation', tilt)
      window.addEventListener('devicemotion', shake)
      deadline = setTimeout(() => failed('未收到方向数据'), 3500)
    }
    if (token !== session) return
    connected = true
    launch()
  } catch {
    if (token === session) failed('设备不支持、模型加载失败或权限未开启')
  }
}
function track(id, k, x, y, v = 0) {
  if (page === 'listen' && (!playing || gap)) return
  if (!offsets[id]) offsets[id] = { x, y, v }
  let ref = offsets[id]
  if (k !== 8) {
    ref.u = (ref.u ?? x) * 0.4 + x * 0.6
    ref.w = (ref.w ?? y) * 0.4 + y * 0.6
    x = ref.u
    y = ref.w
  }
  let u = clamp(0.5 + (x - ref.x) * sensitivity),
    w = clamp(0.5 + (y - ref.y) * sensitivity)
  if (!contacts.has(id)) input(id, 'down', u, w, k, v)
  let c = contacts.get(id)
  if (!c) return
  if (k === 10 ? Math.abs(v - ref.v) > 0.05 : Math.hypot(u - c.x, w - c.y) > 0.016) {
    input(id, 'move', u, w, k, v)
    if (k === 10) {
      ref.v = v
      c.last = c.t
    }
  }
}
function statusText(s) {
  if ($('status')) $('status').textContent = s
}
function camera(t) {
  if (!connected || mode !== 1 || t - lastFrame < 70 || !video) return
  lastFrame = t
  try {
    let p = detector.detectForVideo(video, t).landmarks[0]
    let palms = hands.detectForVideo(video, t).landmarks
    statusText(p || palms.length ? '正在跟踪' : '请进入镜头')
    let visible = new Set()
    function mark(id, k, x, y, value) {
      visible.add(id)
      track(id, k, 1 - x, y, value)
    }
    if (p?.[0]?.visibility > 0.6) mark('头', 7, p[0].x, p[0].y)
    if (p?.[11]?.visibility > 0.6 && p[12].visibility > 0.6)
      mark('肩', 6, (p[11].x + p[12].x) / 2, (p[11].y + p[12].y) / 2)
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
    palms.sort((a, b) => a[9].x - b[9].x)
    for (let i = 0; i < 2; i++) {
      let hand = palms[i],
        wrist = p?.[15 + i]
      if (hand) {
        let center = hand[9]
        mark('掌' + i, 5, center.x, center.y)
        let reach = [8, 12, 16, 20].reduce((sum, j) => sum + distance(hand[j], hand[0]), 0)
        let openness = clamp((reach / Math.max(0.01, 4 * distance(hand[0], center)) - 0.86) / 1.25)
        mark('指' + i, 10, center.x, center.y, openness)
      } else if (!palms.length && wrist?.visibility > 0.65) mark('掌' + i, 5, wrist.x, wrist.y)
    }
    for (let id of Object.keys(offsets)) {
      if (visible.has(id)) {
        offsets[id].seen = t
        continue
      }
      if (t - offsets[id].seen < 240) continue
      let c = contacts.get(id)
      if (c) input(id, 'up', c.x, c.y, c.src)
      delete offsets[id]
    }
  } catch {
    failed('摄像头跟踪中断')
  }
}
function tilt(e) {
  if (e.gamma == null || e.beta == null) return
  clearTimeout(deadline)
  if (!playing && page === 'listen') return
  statusText('已连接')
  offsets.tilt = [e.gamma, e.beta, e.alpha]
  offsets.alpha ??= e.alpha || 0
  track(
    '手机',
    8,
    (e.gamma + ((((e.alpha || 0) - offsets.alpha + 540) % 360) - 180) * 0.5) / 70,
    e.beta / 70,
  )
}
function shake(e) {
  if (page === 'listen' && (!playing || gap)) return
  let a = e.acceleration
  if (a && Math.hypot(a.x, a.y, a.z) * sensitivity > 2.8 && performance.now() - lastSensor > 260) {
    offsets.shake = Math.hypot(a.x, a.y, a.z)
    lastSensor = performance.now()
    input('晃', 'down', 0.5, 0.5, 9)
    input('晃', 'move', 0.5, 0.4, 9)
    input('晃', 'up', 0.5, 0.4, 9)
  }
}
let W,
  H,
  mouse = {},
  art,
  stars = [],
  dust = [],
  tick = 0
const color = ['#99efdc', '#b6b1ff', '#ffb4cd', '#ffe0aa', '#94bafa', '#aaffdf']
function resize() {
  W = innerWidth
  H = innerHeight
  let ratio = Math.min(2, devicePixelRatio, Math.max(1, Math.sqrt(3200000 / (W * H))))
  canvas.width = W * ratio
  canvas.height = H * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  stars = Array.from({ length: Math.floor((W * H) / 650) }, () => [
    Math.random() * W,
    Math.random() * H,
    Math.random() ** 4 * 1.5 + 0.28,
    Math.random() * 7,
  ])
  particles = []
  art = null
}
window.onresize = resize
function makeArt() {
  art = document.createElement('canvas')
  art.width = canvas.width
  art.height = canvas.height
  let g = art.getContext('2d')
  g.scale(canvas.width / W, canvas.height / H)
  let h = Math.min(H, W * 0.86)
  let palette = [
    [104, 232, 225],
    [119, 189, 249],
    [159, 127, 251],
    [220, 158, 255],
    [255, 181, 175],
    [255, 203, 153],
  ]
  let rand = Math.random
  // Sample multiple folded, translucent surfaces, with dense ridges along their edges.
  for (let layer = 0; layer < 3; layer++) {
    let grad = g.createLinearGradient(0, 0, W, 0)
    palette.forEach(([r, b, c], i) => grad.addColorStop(i / 5, 'rgb(' + r + ',' + b + ',' + c + ')'))
    g.fillStyle = grad
    for (let j = 0; j < 165; j++) {
      let v = j / 164
      g.globalAlpha = 0.17 + 0.59 * Math.pow(Math.abs(2 * v - 1), 5)
      for (let i = 0; i < W * 1.18; i++) {
        let u = i / (W * 1.18)
        let x = u * W
        let y =
          H * 0.61 +
          h *
            (0.057 * Math.sin(10 * u - 2.7 + v * 2 + layer * 0.6) +
              0.085 * Math.sin(5.7 * u - 0.6 + v * 2.4 + layer * 0.55) -
              0.117 * Math.exp(-(((u - 0.78 + 0.14 * (v - 0.4) + 0.045 * layer) / 0.137) ** 2)) +
              0.055 * Math.sin(15 * u + v * 3 + layer * 0.7) +
              0.107 * (v - 0.5) +
              layer * 0.039)
        let scatter = rand() ** 6 * h * 0.073
        let size = (0.42 + rand() ** 4 * 1.15) * (layer === 1 ? 1 : 0.8)
        g.fillRect(
          x + (rand() - 0.5) * scatter,
          y + (rand() - 0.5) * scatter + rand() * 1.7,
          size,
          size,
        )
      }
    }
  }
}
function backdrop(t) {
  if (!art) makeArt()
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  let y = Math.sin(t * 0.65) * H * 0.012
  // Move narrow slices of the cached point cloud to animate the surface without resampling it.
  for (let x = 0; x < W; x += 3) {
    let dx = x - mouse.x
    let impulse = mouse.t
      ? Math.exp(-Math.abs(dx) / 90 - (performance.now() - mouse.t) / 460) *
        32 *
        Math.sin(dx / 36 + t * 4)
      : 0
    let dy = impulse + y + H * 0.014 * Math.sin((x / W) * 10 - t * 0.85)
    ctx.drawImage(art, (x / W) * art.width, 0, (3 * art.width) / W, art.height, x, dy, 3, H)
  }
  ctx.globalAlpha = 0.62
  ctx.filter = 'blur(12px)'
  ctx.drawImage(art, 0, y, W, H)
  ctx.restore()
  for (let [x, b, r, a] of stars) {
    ctx.fillStyle = color[Math.floor((x / W) * 3)]
    ctx.globalAlpha = 0.39 + 0.29 * Math.sin(a + t)
    ctx.beginPath()
    ctx.arc(x + Math.sin(t * 0.34 + a) * 9, b + Math.cos(t * 0.41 + a) * 10, r, 0, 7)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}
function visual(e) {
  if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) return
  if (page === 'create' && e.action === 'hit') {
    for (let i = 0; i < 30; i++)
      dust.push({
        x: e.x,
        y: e.y,
        dx: Math.cos(i * 2.4) * (0.02 + i * 0.004),
        dy: Math.sin(i * 2.4) * (0.02 + i * 0.004),
        born: performance.now(),
        ink: color[e.v % 5],
      })
  }
  if (page === 'review' && !raw && (e.t < record.edit.a || e.t > record.edit.b)) return
  e = { ...e, born: performance.now() }
  if (
    e.op === 'down' ||
    e.kind === 0 ||
    e.action === 'hit' ||
    (e.action === 'move' && Math.random() < 0.1)
  )
    rings.push(e)

  if (e.turn) rings.push(e)
  if (e.op==='down' || e.op==='up' || e.op==='cancel' || e.action || e.kind!=null || e.moving!==false) trails.push(e)
}
function drawField(t) {
  let listening = page === 'listen',
    landing = page === 'home'
  let active = [...contacts.values()].filter((c) => !c.src || c.path > 0 || c.active.size)
  if (landing && performance.now() - mouse.t < 900) active = [mouse]
  if (landing && active.length) active = [{ x: mouse.x / W, y: mouse.y / H }]
  if (!active.length && (page === 'review' || page === 'create') && playing) {
    let seen = new Set()
    for (let i = trails.length - 1; i >= 0 && now() - trails[i].t < 0.22; i--) {
      let p = trails[i]
      if (!seen.has(p.id) && p.action !== 'end') active.push(p)
      seen.add(p.id)
    }
  }
  let count = Math.floor(
    quality * Math.min(1, (W * H) / 650000 + 0.35) * (landing ? 420 : listening ? 560 : 1420),
  )
  ctx.fillStyle = listening ? '#d3d9e5' : '#a7deda'
  for (let i = 0; i < count; i++) {
    let p = (particles[i] ??= {
      x: Math.random() * W,
      y: Math.random() * H,
      vx: 0,
      vy: 0,
      r: 0.5 + Math.random() * 1.4,
    })
    if (!listening) ctx.fillStyle = color[i % 5]
    p.vx += Math.sin(i + t) * 0.018
    p.vy += Math.cos(i + t) * 0.018
    if (active.length) {
      let a = active[i % active.length],
        b = active[(i + 1) % active.length]
      let blend = a.pinch && i % 3 === 0 ? 0.5 + 0.5 * Math.sin(t * 2 + i) : 0
      let dx = (a.x * (1 - blend) + b.x * blend) * W - p.x,
        dy = (a.y * (1 - blend) + b.y * blend) * H - p.y
      let dist = Math.hypot(dx, dy)
      if (dist < 150 || a.pinch || (mode && page !== 'home')) {
        let f = (dist < 9 ? -0.027 : a.pinch && a.spread > 0 ? -0.009 : 0.012) * (listening ? 0.45 : 1) * (!a.src && a.touchMotion!==undefined && audio && (listening?now():audio.currentTime-origin)-a.touchMotion>.24 ? .35 : 1)
        if (a.src === 8) {
          p.vx += (a.x - 0.5) * 2
          p.vy += (a.y - 0.5) * 2
        }
        p.vx += dx * f - dy * 0.004
        p.vy += dy * f + dx * 0.004
        p.pull = 1
      }
    } else if (p.pull) {
      p.vx += Math.cos(i) * 2.7
      p.vy += Math.sin(i) * 2.7
      p.pull = 0
    }
    p.x += p.vx
    p.y += p.vy
    p.vx *= 0.939
    p.vy *= 0.939
    if (p.x < 0) p.x = W
    if (p.x > W) p.x = 0
    if (p.y < 0) p.y = H
    if (p.y > H) p.y = 0
    ctx.globalAlpha = active.length ? 0.92 : listening ? 0.52 : 0.68
    const size = p.r * (active.length ? 1.65 : 1.15)
    ctx.fillRect(p.x, p.y, size, size)
  }
  ctx.globalAlpha = 1
}
function pathsView(g, list, w, h, edit, age) {
  const preview = w <= 240 && h <= 104
  if (preview) {
    g.save()
    g.shadowBlur = 5
    g.shadowColor = '#67dbff'
  }
  let prev = {}
  g.lineCap = 'round'
  for (let e of list) {
    let x = e.x * w,
      y = e.y * h,
      p = prev[e.id]
    let ink = edit?.color || (page === 'listen' ? '#d4d9e4' : color[(e.v ?? e.kind ?? 0) % 6])
    g.globalAlpha = edit?.alpha ?? (age ? clamp(1 - (performance.now() - e.born) / 1300) * 0.65 : 0.8)
    g.fillStyle = g.strokeStyle = ink
    if (edit?.style === 1 && e.kind !== 0) continue
    if (
      e.kind === 0 ||
      e.action === 'hit' ||
      edit?.style === 3 ||
      e.op === 'down' ||
      e.kind === 2 ||
      !p
    ) {
      g.beginPath()
      g.arc(x, y, preview ? (e.kind === 0 ? 8 : 4) : e.kind === 0 ? 5 : 2, 0, 7)
      g.fill()
    } else if (e.op !== 'up' && e.action !== 'end') {
      g.lineWidth = preview ? 4 : edit?.style === 2 ? 1 + Math.min(8, e.speed / 140) : 2
      g.beginPath()
      g.moveTo(p.x * w, p.y * h)
      g.lineTo(x, y)
      g.stroke()
    }
    prev[e.id] = e
  }
  g.globalAlpha = 1
  if (preview) g.restore()
}
let quality = 1,
  previousFrame = 0,
  measurements = []
function frame(t) {
  if (t - previousFrame < 200 && t > previousFrame) measurements.push(t - previousFrame)
  previousFrame = t
  if (measurements.length >= 90) {
    let avg = measurements.reduce((a, b) => a + b, 0) / measurements.length
    quality = Math.max(0.4, Math.min(1, quality + (avg > 23 ? -0.15 : avg < 18 ? 0.08 : 0)))
    measurements = []
  }
  requestAnimationFrame(frame)
  ctx.clearRect(0, 0, W, H)
  if (['home', 'choose', 'prepare', 'map', 'archive'].includes(page)) backdrop(t * 0.001)
  if (['trial','create'].includes(page)) touchTick()
  camera(t)
  dust = dust.filter((d) => t - d.born < 900)
  for (let d of dust) {
    let u = clamp((t - d.born) / 900)
    ctx.globalAlpha = (1 - u) ** 2
    ctx.fillStyle = d.ink
    ctx.fillRect((d.x + d.dx * Math.sqrt(u)) * W, (d.y + d.dy * Math.sqrt(u)) * H, 3, 3)
  }
  ctx.globalAlpha = 1
  if (page === 'create' || page === 'trial') {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.shadowBlur = 13
    ctx.shadowColor = '#8fdcff'
    pathsView(ctx, trails.slice(-90), W, H, null, true)
    for (let c of contacts.values())
      if (c.held) {
        let x = c.x * W,
          y = c.y * H,
          r = 62 + 10 * Math.sin(t / 350)
        let gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
        gradient.addColorStop(0, '#acebdd77')
        gradient.addColorStop(1, '#acebdd00')
        ctx.fillStyle = gradient
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
    ctx.restore()
  }
  if (page === 'listen' && playing && !gap && now() > 5 && $('hint')) $('hint').style.opacity = 0
  if (page === 'listen' && playing && gap && audio.currentTime >= deadlineGap) advance()
  if (page === 'listen' && playing && !gap) {
    for (let c of contacts.values())
      if (!c.src && !c.pinch && c.path < 14 / recognition && !c.held && now() - c.start >= 0.36) hold(c)
    if (now() >= record.duration) advance()
  }
  if (page === 'trial' || page === 'create') {
    for (let c of [...contacts.values()])
      if (c.src && c.active.size && audio.currentTime - origin - c.last > 0.32)
        input(c.id, 'up', c.x, c.y, c.src)
  }
  if (['trial', 'create'].includes(page)) {
    for (let c of contacts.values())
      if (c.held && c.active.has(2) && audio.currentTime - origin - (c.lastHold ?? c.start) > 0.08) {
        c.lastHold = audio.currentTime - origin
        emit(
          {
            id: c.id,
            t: c.lastHold,
            x: c.x,
            y: c.y,
            duration: c.lastHold - c.start,
            kind: 2,
            op: 'hold',
          },
          c,
        )
      }
  }
  if (page === 'trial' || page === 'create')
    for (let c of contacts.values())
      if (
        !c.src &&
        !c.pinch &&
        c.path < 14 / recognition &&
        !c.held &&
        audio.currentTime - origin - c.start >= 0.36
      )
        hold(c)
  if (
    page === 'listen' &&
    playing &&
    !gap &&
    now() > 5 &&
    !record.data.some((e) => e.kind != null) &&
    $('hint')
  )
    $('hint').style.opacity = 0
  if (playing && page !== 'listen') {
    while (cursor < events.length && events[cursor].t <= now()) {
      let e = events[cursor++]
      visual(e)
      if (page === 'create') playNote({ ...e, id: 'replay-' + e.id })
    }
    if (now() >= (page === 'review' && !raw ? record.edit.b : duration())) {
      if (recording) commit()
      else if (page === 'create' && loop) seek(0, true)
      else {
        pause()
        pos = page === 'review' && !raw ? record.edit.b : duration()
        if (page === 'create') drawStudio()
      }
    }
  }
  if ($('time'))
    $('time').textContent =
      (page === 'create' ? layers.length + ' 层 · ' : '') +
      stamp(Math.min(duration(), now())) +
      ' / ' +
      (Number.isFinite(duration()) ? stamp(duration()) : '自由')
  if ($('seek')) $('seek').value = now()
  if (['listen', 'trial', 'create', 'home', 'review'].includes(page)) drawField(t * 0.001)
  if (page === 'review' && !raw && record.edit.style === 3)
    trails = trails.filter((e) => now() - e.t <= 1.2)
  if (page === 'review' && !raw && record.edit.style === 0 && $('seek').dataset.full === '1')
    trails = record.data.filter((p) => p.t >= record.edit.a && p.t <= record.edit.b)
  if (page !== 'review') trails = trails.filter((p) => t - p.born < 1300)
  pathsView(ctx, trails, W, H, page === 'review' && !raw ? record.edit : null, page !== 'review')
  rings = rings.filter((p) => t - p.born < 820)
  for (let p of rings) {
    let u = clamp((t - p.born) / 820)
    ctx.globalAlpha = 1 - u
    ctx.strokeStyle = page === 'listen' ? '#ccd5df' : '#a1e9df'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(p.x * W, p.y * H, 6 + 55 * Math.sqrt(u), 0, 7)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  if (t - tick > 60) {
    tick = t
    document.querySelectorAll('canvas[data-k],canvas[data-id]').forEach((el) => {
      let g = el.getContext('2d')
      g.clearRect(0, 0, el.width, el.height)
      let sample = (page === 'create' ? instrument() : rules).find((r) => r.k === +el.dataset.k)?.sample
      let data = el.dataset.id
        ? history.find((r) => r.id === +el.dataset.id).data
        : sample?.map(([x, y]) => ({ x, y }))
      if (data)
        pathsView(
          g,
          data.slice(0, 1 + Math.floor((data.length * (t % 2500)) / 2500)),
          el.width,
          el.height,
          { color: '#afecdc', alpha: 0.9 },
        )
    })
  }
}
function hold(c) {
  c.held = true
  emit(
    {
      id: c.id,
      t: page === 'listen' ? now() : audio.currentTime - origin,
      x: c.x,
      y: c.y,
      duration: 0.36,
      op: 'hold',
      kind: 2,
    },
    c,
  )
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (recording) commit()
    else if (playing) pause()
    endContacts()
  }
})
