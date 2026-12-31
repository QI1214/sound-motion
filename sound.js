let audio,
  master,
  volume = 0.55,
  sources = [],
  voices = new Map()
const clips = ['脉动', '山谷', '浮云', '跳石']
const tones = ['水滴', '木鼓', '风铃', '暖弦', '低鸣']
const kinds = ['轻敲', '滑动', '长按', '聚散', '画圈', '挥手', '侧身', '摇头', '倾转', '轻晃', '开合']
const score = []
for (let i = 0; i < 24; i++) {
  let t = i * 0.5
  score.push([0, t, i % 4 ? 152 : 88, 1, 0.3])
  if (i % 2) score.push([0, t + 0.25, 980, 0, 0.08])
  if (i % 2 === 0)
    score.push([1, t, [262, 330, 392, 494, 440, 330, 294, 392, 523, 440, 330, 262][i / 2], 3, 0.99])
  if (i % 8 === 0)
    for (let ratio of [1, 1.5, 2]) score.push([2, t, [196, 220, 175][i / 8] * ratio, 4, 4])
  if (i % 4 !== 2) score.push([3, t, [523, 784, 0, 659, 440, 880, 0, 587][i % 8], 2, 0.19])
}
function unlock() {
  if (!audio) {
    audio = new AudioContext()
    master = audio.createGain()
    master.gain.value = volume
    master.connect(audio.createDynamicsCompressor()).connect(audio.destination)
  }
  audio.resume()
}
function stopSound() {
  for (let o of sources) {
    if (o.level) {
      const time=audio.currentTime
      o.level.gain.cancelScheduledValues(time)
      o.level.gain.setTargetAtTime(0,time,.009)
      o.stop(time+.055)
    } else o.stop()
  }
  sources = []
  voices.clear()
}
function synth(freq, tone, start, len, offset = 0) {
  let osc = audio.createOscillator(),
    g = audio.createGain()
  osc.type = ['sine', 'sine', 'triangle', 'triangle', 'sine'][tone]
  osc.connect(g).connect(master)
  osc.frequency.setValueAtTime(freq, start)
  if (tone === 1) osc.frequency.exponentialRampToValueAtTime(freq * 0.32, start + 0.09)
  let a = g.gain,
    end = start + len - offset,
    attack = [0.006, 0.004, 0.008, 0.09, 0.8][tone],
    level = [0.29, 0.57, 0.16, 0.15, 0.13][tone]
  a.setValueAtTime(0, start)
  a.linearRampToValueAtTime(level * Math.min(1, (offset + 0.01) / attack), Math.min(start + 0.008, end))
  if (start + attack - offset > start + 0.008 && attack < len)
    a.linearRampToValueAtTime(level, start + attack - offset)
  if (tone >= 3) a.setValueAtTime(level, Math.max(start, end - Math.min(len * 0.45, attack * 1.6)))
  a.exponentialRampToValueAtTime(0.0001, end)
  osc.start(start)
  osc.stop(end + 0.01)
  osc.level=g
  sources.push(osc)
  osc.onended = () => {
    sources = sources.filter((x) => x !== osc)
  }
  return { osc, g }
}
function music(index, pos, track) {
  if (track?.channels) {
    const buffer = audio.createBuffer(track.channels.length, track.channels[0].length, track.rate)
    track.channels.forEach((channel,i)=>buffer.copyToChannel(channel,i))
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(master)
    sources.push(source)
    source.start(0, pos)
    return
  }
  if (track) return
  for (let [id, t, f, v, d] of score)
    if (id === index && t + d > pos)
      synth(f, v, audio.currentTime + Math.max(0, t - pos), d, Math.max(0, pos - t))
}
function interpret(rule, e, id) {
  const { k, input, output, max, min, low, high, s, reverse } = rule
  const values = {
    ...e,
    y: 1 - e.y,
    interval: e.interval ?? 0.5,
    amplitude: e.amplitude ?? 0,
    spread: Math.abs(e.spread || 0),
    tilt: Math.abs(e.tilt?.[0] ?? (e.x - 0.5) * 70),
  }
  let fraction = clamp(0.5 + (((values[input] ?? 0) - min) / (max - min) - 0.5) * s)
  let amount = low + (high - low) * (reverse ? 1 - fraction : fraction)
  let pitch = output === 'pitch' ? amount : 0.5
  let steps = scale ? [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.round(pitch * 10)] : 24 * pitch
  return {
    id: id + '-' + k,
    k,
    f: ([1, 4].includes(rule.v) ? 98 : 262) * 2 ** (steps / 12),
    v: output === 'tone' ? Math.round(amount * 4) : rule.v,
    action: [0, 9].includes(k) ? 'hit' : 'move',
    x: e.x,
    y: e.y,
    gain: output === 'gain' ? 0.08 + amount : 1,
    bright: output === 'bright' ? amount : 0.68,
    echo: ['echo', 'space'].includes(output) ? amount : 0.07,
    pan: output === 'pan' ? amount * 2 - 1 : 0,
    tail: output === 'length' ? 0.05 + amount * 0.65 : 0.04,
  }
}
function scheduleNote(context, bus, map, n, t) {
  const key = n.id
  let voice = map.get(key)
  if (n.action === 'end') {
    if (!voice) return
    voice.level.gain.setTargetAtTime(0, t, voice.tail)
    voice.osc.stop(t + voice.tail * 6)
    map.delete(key)
    return
  }
  const hit = n.action === 'hit'
  if (hit || !voice) {
    const osc = context.createOscillator(),
      level = context.createGain(),
      filter = context.createBiquadFilter()
    const pan = context.createStereoPanner(),
      delay = context.createDelay(),
      wet = context.createGain()
    osc.connect(filter).connect(level).connect(pan).connect(bus)
    pan.connect(delay).connect(wet).connect(bus)
    delay.delayTime.value = 0.19
    level.gain.value = 0
    osc.frequency.value = n.f
    osc.start(t)
    voice = { osc, level, pan, filter, wet }
    if (hit) osc.stop(t + (n.life == null ? 0.5 + 2 * (n.tail || 0.04) : n.life + .09))
    else map.set(key, voice)
    if (context === audio) {
      osc.level=level
      sources.push(osc)
      osc.onended = () => {
        sources = sources.filter((o) => o !== osc)
      }
    }
  }
  const { osc, level, filter, pan, wet } = voice
  voice.tail = n.tail || 0.04
  osc.type = ['sine', 'sine', 'triangle', 'sawtooth', 'triangle'][n.v]
  osc.frequency.setTargetAtTime(n.f, t, 0.02)
  filter.frequency.setTargetAtTime(250 + 8500 * (n.bright ?? 0.7) ** 2, t, 0.03)
  pan.pan.setTargetAtTime(n.pan || 0, t, 0.025)
  wet.gain.setTargetAtTime((n.echo || 0) * 0.65, t, 0.02)
  level.gain.setTargetAtTime((n.gain ?? 1) * (hit ? 0.32 : 0.115), t, hit ? 0.003 : 0.035)
  if (hit) {
    if (n.v === 1) osc.frequency.exponentialRampToValueAtTime(n.f * 0.32, t + 0.09)
    level.gain.setTargetAtTime(0, t + (n.life ?? .018), n.life == null ? voice.tail + [0.04, 0.015, 0.09, 0.14, 0.21][n.v] : .015)
  }
}
function playNote(n) {
  scheduleNote(audio, master, voices, n, audio.currentTime)
}
async function wav(i) {
  const item = history[i],
    rate = 24000
  const length = item.duration || 8
  const render = new OfflineAudioContext(2, Math.ceil((length + 2) * rate), rate)
  const bus = render.createDynamicsCompressor()
  bus.connect(render.destination)
  const live = new Map()
  for (let e of mix(item.layers)) scheduleNote(render, bus, live, e, e.t)
  for (let id of live.keys()) scheduleNote(render, bus, live, { id, action: 'end' }, length)
  const buffer = await render.startRendering()
  let bytes = new ArrayBuffer(44 + buffer.length * 4),
    view = new DataView(bytes)
  function tag(i, s) {
    Array.from(s).forEach((a, j) => view.setUint8(i + j, a.charCodeAt(0)))
  }
  tag(0, 'RIFF')
  tag(8, 'WAVEfmt ')
  tag(36, 'data')
  for (let [offset, v] of [
    [4, bytes.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * 4],
    [40, bytes.byteLength - 44],
  ])
    view.setUint32(offset, v, true)
  for (let [offset, v] of [
    [20, 1],
    [22, 2],
    [32, 4],
    [34, 16],
  ])
    view.setUint16(offset, v, true)
  for (let ch = 0; ch < 2; ch++)
    buffer
      .getChannelData(ch)
      .forEach((v, j) => view.setInt16(44 + j * 4 + 2 * ch, Math.max(-1, Math.min(1, v)) * 32767, true))
  let link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
  link.download = (item.name || '作品') + '.wav'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 6000)
}
