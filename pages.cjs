const fs = require('node:fs')
const path = require('node:path')

const output = path.join(__dirname, 'dist')
const vision = 'node_modules/@mediapipe/tasks-vision'
fs.mkdirSync(output, { recursive: true })
for (const file of ['index.html', 'style.css', 'experience.js', 'mapping.js', 'touch.js', 'sound.js', 'pose.task', 'hand.task']) {
  fs.copyFileSync(path.join(__dirname, file), path.join(output, file))
}

// Keep the local preview paths intact and publish only the browser runtime.
const script = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8')
fs.writeFileSync(path.join(output, 'app.js'), script.replaceAll(vision, 'vision'))
fs.mkdirSync(path.join(output, 'vision'), { recursive: true })
for (const file of ['vision_bundle.mjs', 'wasm']) {
  fs.cpSync(path.join(__dirname, vision, file), path.join(output, 'vision', file), { recursive: true })
}
