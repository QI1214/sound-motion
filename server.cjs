const http = require('http')
const fs = require('fs')
const path = require('path')
const types = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.wasm': 'application/wasm',
}
const port = Number(process.env.SOUND_PORT || 5190)
const url = 'http://127.0.0.1:' + port + '/'
function ready() {
  console.log(url)
  if (process.argv.includes('--open')) {
    require('child_process').execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url])
  }
}
http
  .createServer((req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html'
    if (
      !/^(index\.html|style\.css|experience\.js|mapping\.js|touch\.js|app\.js|sound\.js|(pose|hand)\.task|node_modules\/@mediapipe\/tasks-vision\/(vision_bundle\.mjs|wasm\/[\w.]+))$/.test(
        file,
      ) ||
      !fs.existsSync(path.join(__dirname, file))
    )
      return res.writeHead(404).end()
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream')
    fs.createReadStream(path.join(__dirname, file)).pipe(res)
  })
  .on('error', async (error) => {
    if (error.code !== 'EADDRINUSE') throw error
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) })
      if ((await response.text()).includes('id="field"')) return ready()
    } catch {}
    console.error('Port 5190 is busy. Open SoundMotion.html directly.')
    process.exitCode = 1
  })
  .listen(port, '127.0.0.1', ready)
