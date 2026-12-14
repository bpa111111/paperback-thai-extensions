import fs from 'node:fs'
import path from 'node:path'

const SOURCES = [
  // 23 MangaThemesia
  ['Doujin69', 'doujin69'],
  ['DoujinMoon', 'doujinmoon'],
  ['EcchiDoujin', 'ecchidoujin'],
  ['FinManga', 'finmanga'],
  ['FlashManga', 'flashmanga'],
  ['GodDoujin', 'goddoujin'],
  ['GodhMan', 'godhman'],
  ['GoManga', 'gomanga'],
  ['InuManga', 'inumanga'],
  ['MangaNeko', 'manganeko'],
  ['Mangastep', 'mangastep'],
  ['NTRManga', 'ntrmanga'],
  ['One08Read', 'one08read'],
  ['One668Manga', 'one668manga'],
  ['ReaperTrans', 'reapertrans'],
  ['SingManga', 'singmanga'],
  ['SlowManga', 'slowmanga'],
  ['Sodsaime', 'sodsaime'],
  ['SpeedManga', 'speedmanga'],
  ['TanukiManga', 'tanukimanga'],
  ['ThaiManga', 'thaimanga'],
  ['ToomTamManga', 'toomtammanga'],
  ['ToonHunter', 'toonhunter'],
  // 5 Madara
  ['Cat300', 'cat300'],
  ['DoujinLc', 'doujinlc'],
  ['DoujinxH', 'doujinxh'],
  ['DoujinZa', 'doujinza'],
  ['MangaLc', 'mangalc'],
  // 6 Custom
  ['Nekopost', 'nekopost'],
  ['Niceoppai', 'niceoppai'],
  ['KingsManga', 'kingsmanga'],
  ['Manga168', 'manga168'],
  ['Toonjai', 'toonjai'],
  ['WhyToon', 'whytoon'],
]

const DENSITIES = ['xxxhdpi', 'xxhdpi', 'xhdpi', 'hdpi', 'mdpi']
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

async function fetchIcon(sourceId, keiDir) {
  const destDir = path.join(process.cwd(), 'src', sourceId, 'includes')
  const destFile = path.join(destDir, 'icon.png')
  fs.mkdirSync(destDir, { recursive: true })

  const candidatePaths = [
    ...DENSITIES.map((d) => `src/th/${keiDir}/res/mipmap-${d}/ic_launcher.png`),
    ...DENSITIES.map((d) => `lib-multisrc/mangathemesia/res/mipmap-${d}/ic_launcher.png`),
    ...DENSITIES.map((d) => `core/src/main/res/mipmap-${d}/ic_launcher.png`),
  ]

  for (const rel of candidatePaths) {
    const url = `https://raw.githubusercontent.com/keiyoushi/extensions-source/main/${rel}`
    const res = await fetch(url)
    if (!res.ok) continue
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_MAGIC)) continue
    fs.writeFileSync(destFile, buf)
    return { sourceId, rel, bytes: buf.length }
  }
  throw new Error(`Missing valid PNG icon for ${sourceId} (${keiDir})`)
}

async function main() {
  const results = await Promise.all(SOURCES.map(([id, dir]) => fetchIcon(id, dir)))
  for (const r of results) {
    console.log(`OK ${r.sourceId.padEnd(14)} (${r.rel}, ${r.bytes} bytes)`)
  }
  console.log(`Fetched ${results.length}/${SOURCES.length} icons.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
