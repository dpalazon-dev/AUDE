// Renders the demo scenes with a virtual clock (every frame lasts exactly 1/30 s)
// and assembles the GIFs and the MP4 with ffmpeg.
//
//   node render.mjs still <scene> <ms> [gif|mp4]   one PNG at <ms> into the scene (out/<lang>/still-*.png)
//   node render.mjs frames <scene> <gif|mp4>       frames into out/<lang>/frames/<mode>-<scene>/
//   node render.mjs gif [scene ...]                optimised GIFs into out/<lang>/gif/ (default: all five)
//   node render.mjs mp4                            full video into out/<lang>/<name>.mp4
//   node render.mjs publish                        copies the GIFs and the MP4 into docs/assets/ of this repository
//
// Environment:
//   LANG         es (default) or en; also accepts locale forms such as en_US.UTF-8
//   CHROME_PATH  path to a Chrome/Chromium executable (default: the installed Google Chrome)
//   GIF_COLORS, GIF_DITHER  GIF palette size (256) and dither (bayer:bayer_scale=3)
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../..')

const rawLang = process.env.LANG ?? ''
const lang = /^(es|en)(?:[_.@-]|$)/.exec(rawLang)?.[1] ?? 'es'
if (rawLang && !/^(es|en)(?:[_.@-]|$)/.test(rawLang)) console.log(`LANG=${rawLang} is not es or en; using es`)

const LANGS = {
  es: {
    gifs: { 1: '1-datos', 2: '2-modelo', 3: '3-plan', 4: '4-cuaderno', 5: '5-practica' },
    mp4: 'primeros-pasos',
  },
  en: {
    gifs: { 1: '1-data', 2: '2-model', 3: '3-plan', 4: '4-notebook', 5: '5-practice' },
    mp4: 'first-steps',
  },
}
const names = LANGS[lang]
const publishDir = path.join(repoRoot, 'docs/assets', lang === 'es' ? 'primeros-pasos' : 'first-steps')

const out = path.join(here, 'out', lang)
const PORT = 5199
const FPS = 30
const GIF_EVERY = 2 // 15 frames/s in the GIF
const HOLD = 1.2 // seconds the last image stays after the "end" mark
const MAX_S = 40

const server = await createServer({ configFile: path.join(here, 'vite.config.mjs') })
await server.listen()
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })

const dims = { gif: { width: 900, height: 558 }, mp4: { width: 1920, height: 1080 } }

async function open(scene, mode) {
  const page = await browser.newPage({ viewport: dims[mode], deviceScaleFactor: 1 })
  page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) console.log(`  [${scene}] ${m.type()}: ${m.text()}`) })
  page.on('pageerror', (e) => console.log(`  [${scene}] pageerror: ${e.message}`))
  await page.goto(`http://127.0.0.1:${PORT}/?scene=${scene}&mode=${mode}&lang=${lang}&record=1&fps=${FPS}`)
  await page.waitForSelector(scene === 'outro' ? '#slot' : '.ss-stage')
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.__stageshow.clock.settle())
  return page
}

const step = (page, n) => page.evaluate((k) => window.__stageshow.clock.step(k), n)
const ended = (page) => page.evaluate(() => document.querySelector('.ss-stage')?.getAttribute('data-mark') === 'end')

async function frames(scene, mode, dir, { every = mode === 'gif' ? GIF_EVERY : 1, maxMs = MAX_S * 1000, quality } = {}) {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const page = await open(scene, mode)
  const clip = { x: 0, y: 0, ...dims[mode] }
  let n = 0
  let holdLeft = null
  const shot = async () => {
    const file = path.join(dir, `${String(n++).padStart(5, '0')}.${quality ? 'jpg' : 'png'}`)
    await page.screenshot({ path: file, clip, ...(quality ? { type: 'jpeg', quality } : {}) })
  }
  await shot()
  for (let f = 0; f * (1000 / FPS) < maxMs; f += every) {
    await step(page, every)
    await shot()
    if (holdLeft === null && scene !== 'outro' && (await ended(page))) holdLeft = Math.round((HOLD * FPS) / every)
    if (scene === 'outro' && n > 3 * FPS / every) break
    if (holdLeft !== null && --holdLeft <= 0) break
  }
  await page.close()
  console.log(`scene ${scene} ${mode}: ${n} frames (${((n * every) / FPS).toFixed(1)} s) -> ${dir}`)
  return n
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' '))
}

async function gif(scene) {
  const dir = path.join(out, 'frames', `gif-${scene}`)
  await frames(scene, 'gif', dir)
  fs.mkdirSync(path.join(out, 'gif'), { recursive: true })
  const file = path.join(out, 'gif', `${names.gifs[scene]}.gif`)
  const pal = path.join(dir, 'palette.png')
  const colors = process.env.GIF_COLORS ?? '256'
  const dither = process.env.GIF_DITHER ?? 'bayer:bayer_scale=3'
  ffmpeg(['-framerate', String(FPS / GIF_EVERY), '-i', path.join(dir, '%05d.png'), '-vf', `palettegen=max_colors=${colors}:stats_mode=full`, pal])
  ffmpeg(['-framerate', String(FPS / GIF_EVERY), '-i', path.join(dir, '%05d.png'), '-i', pal, '-lavfi', `paletteuse=dither=${dither}:diff_mode=rectangle`, '-loop', '0', file])
  console.log(`${file}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`)
}

async function mp4() {
  const parts = []
  for (const scene of ['1', '2', '3', '4', '5', 'outro']) {
    const dir = path.join(out, 'frames', `mp4-${scene}`)
    await frames(scene, 'mp4', dir, { quality: 93 })
    const part = path.join(out, `part-${scene}.mp4`)
    ffmpeg(['-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-r', String(FPS), part])
    parts.push(part)
  }
  const list = path.join(out, 'parts.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  const file = path.join(out, `${names.mp4}.mp4`)
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-crf', '19', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', file])
  console.log(`${file}: ${(fs.statSync(file).size / 1024 / 1024).toFixed(2)} MB`)
}

function publish() {
  fs.mkdirSync(publishDir, { recursive: true })
  for (const f of fs.readdirSync(path.join(out, 'gif'))) fs.copyFileSync(path.join(out, 'gif', f), path.join(publishDir, f))
  fs.copyFileSync(path.join(out, `${names.mp4}.mp4`), path.join(publishDir, `${names.mp4}.mp4`))
  console.log('copied to', publishDir)
}

const [cmd, ...rest] = process.argv.slice(2)
try {
  if (cmd === 'still') {
    const [scene, ms, mode = 'gif'] = rest
    const page = await open(scene, mode)
    await step(page, Math.round((Number(ms) / 1000) * FPS))
    fs.mkdirSync(out, { recursive: true })
    const file = path.join(out, `still-${scene}-${ms}.png`)
    await page.screenshot({ path: file, clip: { x: 0, y: 0, ...dims[mode] } })
    console.log(file, 'ended=', await ended(page))
  } else if (cmd === 'frames') {
    const [scene, mode] = rest
    await frames(scene, mode, path.join(out, 'frames', `${mode}-${scene}`))
  } else if (cmd === 'gif') {
    for (const s of rest.length ? rest : ['1', '2', '3', '4', '5']) await gif(s)
  } else if (cmd === 'mp4') {
    await mp4()
  } else if (cmd === 'publish') {
    publish()
  } else {
    console.log('usage: node render.mjs still|frames|gif|mp4|publish ... (see the header of this file)')
  }
} finally {
  await browser.close()
  await server.close()
}
