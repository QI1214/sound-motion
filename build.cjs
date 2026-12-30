const fs = require('node:fs')
const html = fs.readFileSync('index.html', 'utf8')
const read = (name) => fs.readFileSync(name, 'utf8').replace(/^\uFEFF/, '')
const standalone = html
  .replace(/<link[^>]+style[.]css[^>]+>/, () => '<style>' + read('style.css') + '</style>')
  .replace(
    /<script src="([a-z]+[.]js)"><[/]script>/g,
    (_, file) => '<script>' + read(file) + '</script>',
  )
if (!standalone.includes('function archive(') || standalone.includes('<script src='))
  throw Error('Check entry scripts')
fs.writeFileSync('SoundMotion.html', standalone)
