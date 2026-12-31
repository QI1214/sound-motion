function collection(r = record) {
  if (!r) return []
  return history
    .filter((x) => x.type === 'sense' && (x === r || (r.sessionId && x.sessionId === r.sessionId)))
    .reverse()
}
function actions(r) {
  // Gesture boundaries come from the original strokes, even for edited intervals.
  const result = []
  let groups = new Map()
  for (const e of r.data) {
    if (e.op === 'down' || !groups.has(e.id)) groups.set(e.id, [])
    const points = groups.get(e.id)
    points.push(e)
    if (e.op === 'cancel') {
      groups.delete(e.id)
      continue
    }
    if (e.op !== 'up') continue
    if (points.length === 1 && Number.isInteger(e.kind)) {
      points.unshift({ ...e, op:'down', kind:null, t:e.beatTime ?? e.t-(e.duration||0) })
    }
    groups.delete(e.id)
    const first = points[0]
    for (const k of new Set(points.map((p) => p.kind).filter(Number.isInteger))) {
      const hit = points.find((p) => p.kind === k)
      const t = k === 0 ? first.t : hit.t
      if (t < r.edit.a || t > r.edit.b) continue
      if (k === 3 && result.some((a) => a.k === 3 && Math.abs(a.t - t) < 0.15)) continue
      const sample =
        k === 3 ? r.data.filter((p) => p.t >= first.t && p.t <= e.t && p.count >= 2) : points
      result.push({ k, t, r, hit, points: sample, len: e.t - first.t })
    }
  }
  return result.sort((a, b) => a.t - b.t)
}
function evidence(a) {
  let { r, t, k, points, len } = a
  let notes = score.filter((n) => n[0] === r.clip)
  let near = notes.find((n) => Math.abs(n[1] - t) < 0.14)
  if (k === 0 && r.clip === 0 && notes.some((n) => n[3] === 1 && Math.abs(n[1] - t) < 0.14))
    return '按下靠近鼓点'
  if (k === 2 && r.clip === 2 && len >= 0.6) return '长音中持续触摸'
  if (r.clip === 3 && near && len < 0.4) return '短音附近快速移动或轻敲'
  if (k === 3 && near) return '声音变化时双指聚散'
  if ([1, 5, 6, 7, 8].includes(k) && r.clip === 1) {
    let i = Math.min(notes.length - 1, Math.floor(t))
    let dy = points[0].y - points.at(-1).y
    if (i && Math.abs(dy) > 0.035)
      return (notes[i][2] - notes[i - 1][2]) * dy > 0 ? '与旋律同向移动' : '与旋律反向移动'
  }
}
function findings(r) {
  let list = actions(r),
    texts = []
  if (!list.length)
    return [
      {
        text: r.data.some((e) => e.kind != null) ? '这段选区里，动作线索较少' : '这一段，你安静地听。',
        t: 0,
      },
    ]
  for (let k of new Set(list.map((a) => a.k))) {
    let items = list.filter((a) => a.k === k)
    let descriptions = new Map()
    for (let a of items) {
      let why = evidence(a)
      if (why) descriptions.set(why, (descriptions.get(why) || 0) + 1)
    }
    texts.push({
      text:
        kinds[k] +
        ' ' +
        items.length +
        ' 次 · ' +
        ([...descriptions].map(([w, n]) => n + ' 次' + w).join('，') ||
          '首次出现在 ' + stamp(items[0].t)),
      t: (items.find((a) => evidence(a)) || items[0]).t,
    })
  }
  const holds = list.filter((a) => a.k === 2)
  const combinations = list.filter((a,i)=>i && a.k!==list[i-1].k && a.t-list[i-1].t<.7 && a.t-list[i-1].t>.03)
  if(combinations.length){
    const first=combinations[0]
    const before=list[list.indexOf(first)-1]
    texts.push({text:kinds[before.k]+'之后出现了'+kinds[first.k],t:before.t})
  }
  if (holds.length)
    texts.push({
      text: '最长触碰 ' + Math.max(...holds.map((a) => a.len)).toFixed(1) + ' 秒',
      t: holds[0].t,
    })
  let times = list.map((a) => a.t)
  let breaks = times
    .map((t, i) => ({ t, d: t - (i ? times[i - 1] + list[i - 1].len : 0) }))
    .filter((p) => p.d > 1)
  if (breaks.length) texts.push({ text: breaks.length + ' 次动作间隔超过 1 秒', t: breaks[0].t })
  return texts.concat(relations(r, list))
}
function focusAt(t) {
  raw = true
  seek(Math.max(0, t - 0.45), true)
  rings.push({ ...record.data.find((e) => e.t >= t), born: performance.now() })
}
function suggest() {
  let source = extraHistory ? history.filter((r) => r.type === 'sense') : collection()
  let all = source.flatMap(actions)
  return [...new Set(all.map((a) => a.k))]
    .map((k) => {
      let group = all.filter((a) => a.k === k)
      let windows = new Map()
      for (let a of group) {
        let w = evidence(a)
        if (w)
          (windows.get(w) || windows.set(w, new Set()).get(w)).add(a.r.id + '-' + Math.floor(a.t * 2))
      }
      let [why, times] = [...windows].sort((a, b) => b[1].size - a[1].size)[0] || []
      let count = times?.size || 0
      let independent = new Set(group.map((a) => a.r.id + '-' + Math.floor(a.t * 2))).size
      let support = group.find((a) => evidence(a) === why) || group[0]
      const byClip = new Map()
      for (let a of group) byClip.set(a.r.clip,(byClip.get(a.r.clip)||0)+1)
      const distribution = [...byClip].map(([i,n])=>(clips[i] || '自选音乐')+' '+n+' 次').join(' · ')
      return {
        k,
        count,
        why: count >= 2 && count / independent >= 0.6 ? why : null,
        total: group.length,
        points: support.points,
        clip: support.r.clip,
        t: support.t,
        recordId: support.r.id,
        distribution,
      }
    })
    .sort((a, b) => Number(!!b.why) - Number(!!a.why) || b.total - a.total)
}
function mapping() {
  if (panel.open) panel.close()
  change('map')
  let list = suggest()
  ui.innerHTML =
    header(
      '我的感官乐器',
      rules.length ? mainBtn(draft ? '返回创作' : '开始创作', 'startPlaying()') : '',
    ) +
    `<section class="space"><h2>从你的动作开始</h2><label><input type="checkbox" ${extraHistory ? 'checked' : ''} onchange="extraHistory=this.checked;mapping()"> 参考历史感知</label>
 ${list.some((a) => a.why) ? '' : '<p>暂时还没有发现明显的规律，可以从喜欢的动作开始。</p>'}
 <div class="picks">${list
   .slice(0, 3)
   .map(
     ({ k, total, count, why, clip, distribution, recordId, t }) =>
       `<article><canvas width="240" height="104" data-example="${k}"></canvas><h2>你的${kinds[k]}</h2><small>${distribution}</small><p>${why ? count + ' 个时段' + why : '试一试这段动作能发出什么声音'}</p>${mainBtn('听听它的声音', 'tryRule(' + k + ')')}${btn(clipTitle(history.find(x=>x.id===recordId))+' · '+stamp(t),'review(history.find(x=>x.id==='+recordId+'));focusAt('+t+')','plain')}</article>`,
   )
   .join('')}</div>
 ${touchCards()}
 <details ${list.length ? '' : 'open'}><summary>原有动作与体感映射</summary>${kinds.map((name, k) => btn(name, 'tryRule(' + k + ')')).join(' ')}</details>
 <h3>我的乐器 · ${escText(instrumentName)}</h3>
 ${library()}<div class="row">${btn('命名并存为一套','nameInstrument()')}${btn('新建空白套组','newInstrument()')}${btn('切换档案套组','archive(1)')}${btn('重新感知', "choose('listen')", 'plain')}</div></section>`
  drawSamples(list)
}
function drawSamples(list) {
  // Scale the gesture as a unit so a small movement stays legible in the preview.
  function fitPreview(points) {
    if (!points.length) return points
    let left = 1, right = 0, top = 1, bottom = 0
    for (const p of points) {
      left = Math.min(left, p.x)
      right = Math.max(right, p.x)
      top = Math.min(top, p.y)
      bottom = Math.max(bottom, p.y)
    }
    const scale = Math.min(6, 0.82 / Math.max(right-left, bottom-top, 0.01))
    return points.map(p => ({
      ...p, x: 0.5 + (p.x - (left+right)/2)*scale, y: 0.5 + (p.y - (top+bottom)/2)*scale,
    }))
  }
  const views = [...document.querySelectorAll('[data-example]')].map((el) => [
    el,
    fitPreview(list.find((a) => a.k === +el.dataset.example).points),
  ])
  function animate(t) {
    if (page !== 'map') return
    for (let [el, points] of views) {
      let g = el.getContext('2d')
      g.clearRect(0, 0, 240, 104)
      pathsView(
        g,
        points.filter(
          (p) => p.t - points[0].t <= ((t % 3000) / 3000) * (points.at(-1).t - points[0].t + 0.5),
        ),
        240,
        104,
        { color: '#a5ecdf', alpha: 0.95 },
      )
    }
    if (views.length && views[0][0].isConnected) requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
function startPlaying() {
  if (draft) {
    let d = draft
    quick = false
    draft = null
    mode = d.mode
    compose()
    ;({ layers, layer, recording, dirty, work, loop } = d)
    drawStudio()
    events = mix()
    seek(d.pos, d.playing)
    cursor = events.findIndex((e) => e.t >= d.pos)
    if (cursor < 0) cursor = events.length
    if (mode && !connected) {
      mode = 0
      drawStudio()
      toast('设备已断开，可重新授权')
    }
  } else if (!mode) compose()
  else choose('create')
}
const inputs = {
  y: '上下位置',
  x: '左右位置',
  speed: '移动速度',
  amplitude: '移动幅度',
  duration: '持续时间',
  interval: '敲击间隔',
  dist: '手指距离',
  spread: '聚散速度',
  value: '手掌开合',
  tilt: '设备倾角',
  shake: '晃动幅度',
}
const outputs = {
  pitch: '音高',
  gain: '音量',
  tone: '音色',
  length: '延音',
  bright: '明亮度',
  echo: '混响',
  pan: '左右声像',
  space: '空间感',
}
const limits = {
  y: 1,
  x: 1,
  speed: 1100,
  amplitude: 1,
  duration: 3,
  interval: 1.5,
  dist: 1,
  spread: 3,
  value: 1,
  tilt: 45,
  shake: 15,
}
function ruleFor(k) {
  let key = ['interval', 'y', 'duration', 'dist', 'speed', 'speed', 'x', 'x', 'tilt', 'shake', 'value'][
    k
  ]
  return {
    k,
    v: [0, 3, 4, 2, 4, 3, 4, 3, 3, 1, 2][k],
    s: 1,
    input: key,
    output: k === 3 ? 'space' : k === 2 ? 'gain' : 'pitch',
    reverse: false,
    min: 0,
    max: limits[key],
    low: 0,
    high: 1,
    mode: k < 5 ? 0 : [8, 9].includes(k) ? 2 : 1,
  }
}
function tryRule(k) {
  unlock()
  let a = suggest().find((a) => a.k === k)
  candidate = {
    ...ruleFor(k),
    ...structuredClone(rules.find((r) => r.k === k && r.version!==2)),
    example: a?.points || rules.find((r) => r.k === k && r.version!==2)?.example || [],
    source: a?.why || '自主选择',
    confirmed: false,
  }
  if (a?.why && a.why.includes('反向') && !rules.some((r) => r.k === k)) candidate.reverse = true
  if (candidate.mode !== mode || (mode && !connected)) {
    choose('trial')
    enter(candidate.mode)
  } else trial()
}
function trial() {
  if (candidate.version===2) return trialTouch()
  change('trial')
  origin = audio.currentTime
  let r = candidate
  ui.innerHTML =
    header('试奏 · ' + kinds[r.k], device()) +
    hint('哪一种更接近你刚才的感受？') +
    `<div class="dock"><span id="feedback"></span><div class="row">${btn('暂时跳过', 'mapping()')}${btn('重新试听', 'demoRule()')}${btn('换一种声音', 'candidate.v=(candidate.v+1)%5;demoRule()')}${btn('反过来试试', 'candidate.reverse=!candidate.reverse;demoRule()')}${btn('自己调整', 'adjust()')}<button class="primary" id="keep" disabled onclick="keep()">就是这种感觉</button></div></div>`
  demoRule()
}
function adjust() {
  let r = candidate
  let select = (key, options) =>
    '<select onchange="candidate.' +
    key +
    '=this.value;if(this.dataset.input)candidate.max=limits[this.value];adjust()" ' +
    (key === 'input' ? 'data-input="1"' : '') +
    '>' +
    Object.entries(options)
      .map(
        ([k, v]) =>
          '<option value="' + k + '" ' + (k === r[key] ? 'selected' : '') + '>' + v + '</option>',
      )
      .join('') +
    '</select>'
  let keys = [
    'x',
    'y',
    ...[
      ['interval'],
      ['speed', 'amplitude'],
      ['duration'],
      ['dist', 'spread'],
      ['speed'],
      ['speed'],
      ['amplitude'],
      ['speed'],
      ['tilt'],
      ['shake'],
      ['value'],
    ][r.k],
  ]
  popup(
    '<h2>调整声音</h2>' +
      select('input', Object.fromEntries(keys.map((k) => [k, inputs[k]]))) +
      ' → ' +
      select('output', outputs) +
      ['s', 'min', 'max', 'low', 'high']
        .map(
          (key, i) =>
            '<p>' +
            ['声音变化灵敏度', '动作下限', '动作上限', '声音下限', '声音上限'][i] +
            range(
              'candidate.' + key + '=+this.value;this.nextElementSibling.textContent=this.value',
              r[key],
              i ? 0 : 0.3,
              i === 0 ? 2 : i < 3 ? limits[r.input] : 1,
              i === 0 ? 0.1 : limits[r.input] > 100 && i < 3 ? 1 : 0.01,
            ) +
            '<small>' +
            r[key] +
            '</small></p>',
        )
        .join('') +
      mainBtn(
        '试听调整',
        "if(candidate.max>candidate.min&&candidate.high>candidate.low){panel.close();demoRule()}else alert('上限需要高于下限')",
      ),
  )
}
function demoRule() {
  endContacts()
  stopSound()
  let r = candidate
  $('feedback').textContent =
    '建议音色 · ' +
    tones[r.v] +
    '　' +
    inputs[r.input] +
    ' → ' +
    outputs[r.output] +
    (r.reverse ? ' ↘' : ' ↗')
  attempt = false
  $('keep').disabled = true
  let sample = r.example
  demoPlaying = !!sample.length
  if (!sample.length) {
    $('feedback').textContent+=' · 在画布上试试'+kinds[r.k]
    return
  }
  let c = { id: 'example', active: new Set(), start: 0 }
  let start = performance.now(),
    i = 0,
    token = ++session
  function step() {
    if (token !== session || page !== 'trial') return
    while (i < sample.length && sample[i].t - sample[0].t <= (performance.now() - start) / 1000) {
      let point = sample[i++]
      emit(point, c)
      if (point.op === 'up') for (let k of c.active) endVoice(c, k)
    }
    if (i < sample.length) requestAnimationFrame(step)
    else {
      demoPlaying = false
      for (let k of c.active) endVoice(c, k)
    }
  }
  step()
}
function keep() {
  if (!attempt) return
  candidate.confirmed = true
  if (candidate.example.length) {
    const start = candidate.example[0].t
    candidate.example = candidate.example.map((point) => {
      const {
        id,
        x,
        y,
        t,
        op,
        kind,
        speed,
        amplitude,
        duration,
        interval,
        dist,
        spread,
        value,
        tilt,
        shake,
        count,
      } = point
      return {
        id,
        x,
        y,
        t: t - start,
        op,
        kind,
        speed,
        amplitude,
        duration,
        interval,
        dist,
        spread,
        value,
        tilt,
        shake,
        count,
      }
    })
  }
  candidate.sample = candidate.example.map((p) => [p.x, p.y]).slice(-120)
  rules = rules.filter((r) => ruleIdentity(r)!==ruleIdentity(candidate)).concat(candidate)
  syncDraft(candidate)
  saveRules()
  if (draft) startPlaying()
  else mapping()
}
function stats(r) {
  let points = r.data
  let seconds = 0,
    last = 0,
    rest = 0
  for (let e of points) {
    if (e.op === 'up') {
      let begin = e.start ?? e.t - e.duration
      seconds += Math.max(0, e.t - Math.max(last, begin))
      last = Math.max(last, e.t)
    }
    rest += e.pause > 0.25 ? e.pause : 0
  }
  let xs = points.map((e) => e.x),
    ys = points.map((e) => e.y)
  let span = (p) => (p.length ? Math.round(100 * (Math.max(...p) - Math.min(...p))) : 0)
  return (
    '轻敲 ' +
    points.filter((e) => e.kind === 0).length +
    ' 次 · 横纵跨度 ' +
    span(xs) +
    '% × ' +
    span(ys) +
    '% · 接触 ' +
    seconds.toFixed(1) +
    ' 秒 · 停顿 ' +
    rest.toFixed(1) +
    ' 秒'
  )
}
function titleOf(r) {
  return String(r.name || '音乐作品')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
}
function renameWork(i) {
  let r = history[i],
    name = prompt('给作品取名', r.name || '')
  if (!name?.trim()) return
  r.name = name.trim().slice(0, 60)
  save(r)
  archive(2)
}
function archive(tab = 0) {
  activeTab = tab
  change('archive')
  quick = false
  const sessions = new Set(history.filter(x=>x.type==='sense').map(x=>x.sessionId || x.id))
  let seen = new Set()
  let content = history
    .map((r, i) => {
      if (['sense', 'rules', 'work'][tab] !== r.type) return ''
      let erase = btn('删除', 'del(' + i + ')', 'plain')
      let day = new Date(r.id).toLocaleString()
      if (tab === 0) {
        if (r.sessionId && seen.has(r.sessionId)) return ''
        seen.add(r.sessionId || r.id)
        return (
          '<h3>第 ' + (sessions.size - seen.size + 1) + ' 次感知 · ' +
          new Date(Math.min(...collection(r).map(x=>x.id))).toLocaleString() + ' · ' + collection(r).length + ' 段' +
          '</h3>' +
          collection(r)
            .map((x) => {
              let j = history.indexOf(x)
              return `<article><canvas width="180" height="82" data-id="${x.id}"></canvas><div>${clipTitle(x)} · ${modes[x.mode]} · ${[...new Set(actions(x).map((a) => kinds[a.k]))].join('、') || '静听'}<div class="row">${btn('回放', 'review(history[' + j + '])')}${btn('比较', 'compare(' + j + ')')}${btn('匿名导出', 'exportData(' + j + ')')}${btn('删除', 'del(' + j + ')', 'plain')}</div></div></article>`
            })
            .join('')
        )
      }
      if (tab === 1)
        return (
          '<article>' +
          day +
          ' · ' + escText(r.name || '历史乐器') + ' · ' +
          r.rules.map((a) => escText(ruleLabel(a))).join('、') +
          btn('恢复版本', 'restore(' + i + ')') +
          erase +
          '</article>'
        )
      return `<article><canvas width="180" height="100" data-work="${i}"></canvas><div><h2>${titleOf(r)}</h2>${day} · ${stamp(r.duration || 8)} · ${r.layers.length} 层<p>${r.rules.map((a) => kinds[a.k] + ' → ' + tones[a.v]).join('，')}</p><div class="row">${mainBtn('打开作品', 'openWork(' + i + ')')}${btn('命名', 'renameWork(' + i + ')')}${btn('查看乐器', 'showRules(' + i + ')')}${btn('导出 WAV', 'wav(' + i + ')')}${btn('工程 JSON', 'download(history[' + i + '],"作品")')}${erase}</div></div></article>`
    })
    .join('')
  ui.innerHTML =
    header('我的感官档案') +
    `<section class="space"><div class="row">${['我的感知', '我的乐器', '我的作品'].map((label, j) => btn(label, 'archive(' + j + ')', tab === j ? 'active' : 'plain')).join('')}</div>
 ${tab === 0 ? `<div class="archiveIntro"><div><strong>共 ${sessions.size} 次感知</strong><br><small>按建立时间归档 · 保存在当前浏览器</small></div>${mainBtn(sessions.size ? '再次建立感官档案' : '建立第一份感官档案', "choose('listen')")}</div>` : ''}
 ${tab === 1 ? library() + mainBtn('编辑个人映射', 'mapping()') + btn('导出映射', 'exchange()') + btn('导入映射', "$('file').click()") + '<input type="file" hidden id="file" onchange="receive(this.files[0])">' : ''}
 ${content || '<p>此处还没有记录</p>'}</section>`
  for (let el of ui.querySelectorAll('[data-work]')) {
    let g = el.getContext('2d')
    for (let p of mix(history[el.dataset.work].layers)) {
      g.fillStyle = color[p.v ?? 0]
      let radius = p.action === 'hit' ? 30 : 13
      let x = p.x * 180,
        y = p.y * 100
      let fade = g.createRadialGradient(x, y, 0, x, y, radius)
      fade.addColorStop(0, g.fillStyle)
      fade.addColorStop(1, 'transparent')
      g.globalAlpha = p.action === 'hit' ? 0.9 : 0.22
      g.fillStyle = fade
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
  }
}
resize()
home()
requestAnimationFrame(frame)
// Compare independent gestures against the actual score. Ignore windows without enough motion.
function relations(r, list) {
  const notes = score.filter((n) => n[0] === r.clip)
  let windows = new Map()
  for (const a of list) {
    let note = notes.find((n) => a.t >= n[1] && a.t < n[1] + n[4])
    if (!note || a.k === 0 || a.k === 2 || windows.has(note[1])) continue
    let motion = a.points.filter((e) => e.op === 'move')
    if (motion.length < 2) continue
    let path = motion.reduce(
      (sum, e, j) => (j ? sum + Math.hypot(e.x - motion[j - 1].x, e.y - motion[j - 1].y) : sum),
      0,
    )
    windows.set(note[1], {
      t: a.t,
      power: [0.29, 0.57, 0.16, 0.15, 0.13][note[3]],
      amplitude: path,
      speed: path / Math.max(0.05, a.len),
    })
  }
  let out = []
  for (let key of ['speed', 'amplitude']) {
    let pairs = []
    let samples = [...windows.values()]
    for (let i = 1; i < samples.length; i++) {
      let a = samples[i - 1],
        b = samples[i]
      if (a.power === b.power || Math.abs(a[key] - b[key]) < 0.025) continue
      pairs.push({ t: b.t, sign: Math.sign((b.power - a.power) * (b[key] - a[key])) })
    }
    if (pairs.length < 3) continue
    let sign = Math.sign(pairs.reduce((sum, p) => sum + p.sign, 0))
    let consistent = pairs.filter((p) => p.sign === sign)
    if (consistent.length / pairs.length >= 0.75)
      out.push({
        t: consistent[0].t,
        text:
          consistent.length + ' 次音量变化时，' + inputs[key] + (sign > 0 ? '同向变化' : '反向变化'),
      })
  }
  return out
}
function syncDraft(rule) {
  if (!draft) return
  draft.work.rules = draft.work.rules.filter((r) => ruleIdentity(r)!==ruleIdentity(rule)).concat(structuredClone(rule))
}
function studioPause() {
  if (recording && playing) endContacts()
  pause()
  drawStudio()
}
function showRules(i) {
  popup(
    '<h2>创作时的映射</h2>' +
      history[i].rules
        .map(
          (r) =>
            '<article>' +
            escText(ruleLabel(r)) + (r.enabled===false?' · 已停用':'') +
            (r.version===2 ? ' · '+escText(r.source||'手动建立') : ' · '+inputs[r.input]+' → '+outputs[r.output]+(r.reverse?' ↘':' ↗')) +
            '</article>',
        )
        .join(''),
  )
}
function resetInputSensitivity() {
  popup(
    '<h2>动作识别</h2>移动响应 ' +
      range(
        'recognition=+this.value;localStorage.setItem("motion-threshold",recognition)',
        recognition,
        0.5,
        2,
        0.1,
      ) +
      '<p>灵敏度越高，越小的手指位移也能触发滑动。</p>',
  )
}
let recognition = Number(localStorage.getItem('motion-threshold')) || 1
