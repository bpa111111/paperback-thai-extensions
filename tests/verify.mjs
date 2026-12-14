import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import * as cheerio from 'cheerio'
import CryptoJS from 'crypto-js'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

// Minimal Paperback global `App` stub so compiled lib/ and bundled source.js load outside iOS
globalThis.App = {
    createRequestManager: (info) => ({
        ...info,
        getDefaultUserAgent: async () => 'PaperbackTest/1.0',
        schedule: async () => { throw new Error('Network disabled in unit tests') },
    }),
    createRequest: (info) => info,
    createHomeSection: (info) => ({ items: [], ...info }),
    createPartialSourceManga: (info) => info,
    createPagedResults: (info) => ({ results: [], ...info }),
    createTag: (info) => info,
    createTagSection: (info) => info,
    createSourceManga: (info) => info,
    createMangaInfo: (info) => info,
    createChapter: (info) => info,
    createChapterDetails: (info) => info,
}

const EXPECTED_IDS = [
    'Cat300', 'Doujin69', 'DoujinLc', 'DoujinMoon', 'DoujinZa', 'DoujinxH',
    'EcchiDoujin', 'FinManga', 'FlashManga', 'GoManga', 'GodDoujin', 'GodhMan',
    'InuManga', 'KingsManga', 'Manga168', 'MangaLc', 'MangaNeko', 'Mangastep',
    'NTRManga', 'Nekopost', 'Niceoppai', 'One08Read', 'One668Manga', 'ReaperTrans',
    'SingManga', 'SlowManga', 'Sodsaime', 'SpeedManga', 'TanukiManga', 'ThaiManga',
    'ToomTamManga', 'ToonHunter', 'Toonjai', 'WhyToon',
]

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function testBundles() {
    const versioningPath = path.join(ROOT, 'bundles', 'versioning.json')
    assert.ok(fs.existsSync(versioningPath), 'bundles/versioning.json must exist')

    const versioning = JSON.parse(fs.readFileSync(versioningPath, 'utf8'))
    assert.equal(versioning.sources.length, 34, 'versioning.json must contain 34 sources')

    const ids = versioning.sources.map((s) => s.id).sort()
    assert.deepEqual(ids, EXPECTED_IDS.slice().sort(), 'Source IDs must match expected 34 extensions')

    for (const id of EXPECTED_IDS) {
        const jsPath = path.join(ROOT, 'bundles', id, 'source.js')
        const iconPath = path.join(ROOT, 'bundles', id, 'includes', 'icon.png')
        assert.ok(fs.existsSync(jsPath), `Missing bundle JS for ${id}`)
        assert.ok(fs.statSync(jsPath).size > 1024, `Bundle JS too small for ${id}`)
        assert.ok(fs.existsSync(iconPath), `Missing icon for ${id}`)
        const iconBytes = fs.readFileSync(iconPath)
        assert.ok(iconBytes.subarray(0, 8).equals(PNG_MAGIC), `Invalid PNG magic bytes for ${id}`)
    }

    // Smoke-execute a couple of compiled bundles inside a bare VM sandbox (no Buffer/process)
    for (const id of ['Nekopost', 'FinManga', 'DoujinZa', 'Manga168']) {
        const code = fs.readFileSync(path.join(ROOT, 'bundles', id, 'source.js'), 'utf8')
        const sandbox = {
            App: globalThis.App,
            exports: {},
            module: { exports: {} },
            console,
            setTimeout,
            clearTimeout,
        }
        sandbox.module.exports = sandbox.exports
        vm.runInNewContext(code, sandbox, { filename: `${id}/source.js` })
        const exported = sandbox.module.exports.Sources || sandbox.exports.Sources
        assert.ok(exported && exported[id], `Bundle ${id}/source.js must export Sources.${id}`)
        assert.ok(exported[`${id}Info`], `Bundle ${id}/source.js must export Sources.${id}Info`)
    }
    console.log('PASS: Bundle verification (34 sources, icons, VM execution)')
}

function testSharedUtils() {
    const utils = require(path.join(ROOT, 'lib', 'SharedUtils.js'))

    // 1. parseThaiDate
    const dThai = utils.parseThaiDate('14 ธันวาคม 2569')
    assert.equal(dThai.getUTCFullYear(), 2026)
    assert.equal(dThai.getUTCMonth(), 11)
    assert.equal(dThai.getUTCDate(), 14)

    const dEng = utils.parseThaiDate('December 14, 2026')
    assert.equal(dEng.getUTCFullYear(), 2026)
    assert.equal(dEng.getUTCMonth(), 11)
    assert.equal(dEng.getUTCDate(), 14)

    const before = Date.now()
    const dRelTh = utils.parseThaiDate('เมื่อ 2 ชั่วโมง ที่แล้ว')
    const diffH = before - dRelTh.getTime()
    assert.ok(diffH >= 7_190_000 && diffH <= 7_250_000, `Unexpected relative Thai time diff: ${diffH}`)

    const dRelEn = utils.parseThaiDate('3 days ago')
    const diffD = before - dRelEn.getTime()
    assert.ok(diffD >= 3 * 86_400_000 - 5000 && diffD <= 3 * 86_400_000 + 5000)

    const dIso = utils.parseThaiDate('2025-05-01T12:30:00Z')
    assert.equal(dIso.toISOString(), '2025-05-01T12:30:00.000Z')

    // 2. base64ToBytes + xorDecodeBase64Json (Manga168 mf7:<mangaId>:<chapterNumber> format)
    const sampleUrls = ['https://cdn.example.com/1.webp', 'https://cdn.example.com/2.webp']
    const key = 'mf7:123:1'
    const jsonBytes = Buffer.from(JSON.stringify(sampleUrls), 'utf8')
    const xored = Buffer.alloc(jsonBytes.length)
    for (let i = 0; i < jsonBytes.length; i++) {
        xored[i] = jsonBytes[i] ^ key.charCodeAt(i % key.length)
    }
    const b64Payload = xored.toString('base64')
    const decodedUrls = utils.xorDecodeBase64Json(b64Payload, key)
    assert.deepEqual(decodedUrls, sampleUrls)

    // 3. CryptoJS AES decrypt round-trip (Nekopost AeyTest format)
    const cinfoPayload = { pageItem: [{ pageNo: 2, pageName: 'https://img/2.jpg' }, { pageNo: 1, pageName: 'https://img/1.jpg' }] }
    const encrypted = CryptoJS.AES.encrypt(JSON.stringify(cinfoPayload), 'AeyTest').toString()
    const decrypted = CryptoJS.AES.decrypt(encrypted, 'AeyTest').toString(CryptoJS.enc.Utf8)
    const parsedCinfo = JSON.parse(decrypted)
    const sortedPages = parsedCinfo.pageItem.slice().sort((a, b) => Number(a.pageNo) - Number(b.pageNo)).map((p) => p.pageName)
    assert.deepEqual(sortedPages, ['https://img/1.jpg', 'https://img/2.jpg'])

    // 4. extractNextJsRsc & extractNextJsFromHtml ($D, $L/$1 outlined ref, nested predicate)
    const rscStream = [
        '2:{"name":"ทดสอบ","slug":"test-slug","episodes":"$L3","publishedAt":"$D2026-01-10T00:00:00Z"}',
        '3:[{"no":1,"name":"ตอนที่ 1","publishedAt":"$D2026-01-10T00:00:00Z"}]',
    ].join('\n')
    const content = utils.extractNextJsRsc(
        rscStream,
        (obj) => obj.slug === 'test-slug' && Array.isArray(obj.episodes)
    )
    assert.ok(content)
    assert.equal(content.name, 'ทดสอบ')
    assert.equal(content.episodes.length, 1)
    assert.equal(content.publishedAt, '2026-01-10T00:00:00Z')

    const htmlWithNextF = `<html><body><script>self.__next_f.push([1,${JSON.stringify(rscStream + '\n')}])</script></body></html>`
    const extractedFromHtml = utils.extractNextJsFromHtml(
        htmlWithNextF,
        (obj) => obj.slug === 'test-slug' && Array.isArray(obj.episodes)
    )
    assert.ok(extractedFromHtml)
    assert.equal(extractedFromHtml.episodes[0].no, 1)

    console.log('PASS: SharedUtils unit tests')
}

function testThemeParsers() {
    const { FinManga } = require(path.join(ROOT, 'lib', 'FinManga', 'FinManga.js'))
    const { Cat300 } = require(path.join(ROOT, 'lib', 'Cat300', 'Cat300.js'))

    // MangaThemesia fixture
    const mt = new FinManga()
    const mtDetailsHtml = `
      <div class="bigcontent">
        <div class="thumb"><img data-src="https://www.fin-manga.com/cover.jpg" /></div>
        <h1 class="entry-title">เรื่องทดสอบ</h1>
        <span class="alternative">Test Title, Alt 2</span>
        <div class="tsinfo">
          <div class="imptdt">สถานะ <i>กำลังดำเนินการ</i></div>
          <div class="imptdt">ผู้แต่ง <i>นักเขียน A</i></div>
        </div>
        <div class="mgen"><a href="/genres/action/">Action</a><a href="/genres/fantasy/">Fantasy</a></div>
        <div class="entry-content" itemprop="description"><p>เรื่องย่อทดสอบ</p></div>
      </div>
      <div id="chapterlist"><ul>
        <li><div class="chbox"><div class="eph-num"><a href="https://www.fin-manga.com/ch-2/"><span class="chapternum">ตอนที่ 2</span><span class="chapterdate">14 ธันวาคม 2569</span></a></div></div></li>
        <li><div class="chbox"><div class="eph-num"><a href="https://www.fin-manga.com/ch-1/"><span class="chapternum">ตอนที่ 1</span><span class="chapterdate">13 ธันวาคม 2569</span></a></div></div></li>
      </ul></div>
    `
    const $mt = cheerio.load(mtDetailsHtml)
    const mtManga = mt.parseMangaDetailsFromHtml($mt, '/manga/test/')
    assert.equal(mtManga.mangaInfo.titles[0], 'เรื่องทดสอบ')
    assert.equal(mtManga.mangaInfo.status, 'Ongoing')
    assert.equal(mtManga.mangaInfo.author, 'นักเขียน A')
    assert.equal(mtManga.mangaInfo.image, 'https://www.fin-manga.com/cover.jpg')
    assert.equal(mtManga.mangaInfo.tags[0].tags.length, 2)

    const mtChapters = mt.parseChaptersFromHtml($mt)
    assert.equal(mtChapters.length, 2)
    assert.equal(mtChapters[0].id, '/ch-2/')
    assert.equal(mtChapters[0].chapNum, 2)
    assert.equal(mtChapters[0].langCode, '🇹🇭')

    // Normal <img> pages
    const mtPages1 = mt.parsePagesFromHtml(
        cheerio.load('<div id="readerarea"><img src="https://img/1.jpg"/><img data-lazy-src="https://img/2.jpg"/></div>')
    )
    assert.deepEqual(mtPages1, ['https://img/1.jpg', 'https://img/2.jpg'])

    // ts_reader.run base64 fallback
    const tsPayload = `ts_reader.run({"sources":[{"images":["https://cdn.fin/p1.webp","https://cdn.fin/p2.webp"]}]});`
    const tsB64 = Buffer.from(tsPayload, 'utf8').toString('base64')
    const mtPages2 = mt.parsePagesFromHtml(
        cheerio.load(`<script src="data:text/javascript;base64,${tsB64}"></script>`)
    )
    assert.deepEqual(mtPages2, ['https://cdn.fin/p1.webp', 'https://cdn.fin/p2.webp'])

    // Madara fixture
    const md = new Cat300()
    const mdHtml = `
      <div class="post-title"><h1>โดจินทดสอบ</h1></div>
      <div class="summary_image"><img data-src="https://cat-300.com/thumb.jpg" /></div>
      <div class="author-content"><a>ผู้แต่ง X</a></div>
      <div class="post-status"><div class="post-content_item"><div class="summary-heading">สถานะ</div><div class="summary-content">จบแล้ว</div></div></div>
      <div class="genres-content"><a href="/manga-genre/comedy/">Comedy</a></div>
      <div class="description-summary"><div class="summary__content"><p>คำอธิบาย</p></div></div>
      <ul>
        <li class="wp-manga-chapter"><a href="https://cat-300.com/manga/test/ch-1/">ตอนที่ 1</a><span class="chapter-release-date">10 พฤศจิกายน 2568</span></li>
      </ul>
      <div class="reading-content"><div class="page-break"><img data-src="https://cat-300.com/p1.jpg"/></div></div>
    `
    const $md = cheerio.load(mdHtml)
    const mdManga = md.parseMangaDetailsFromHtml($md, '/manga/test/')
    assert.equal(mdManga.mangaInfo.titles[0], 'โดจินทดสอบ')
    assert.equal(mdManga.mangaInfo.status, 'Completed')
    assert.equal(mdManga.mangaInfo.image, 'https://cat-300.com/thumb.jpg')

    const mdChapters = md.parseChaptersFromHtml($md)
    assert.equal(mdChapters.length, 1)
    assert.equal(mdChapters[0].id, '/manga/test/ch-1/')
    assert.equal(mdChapters[0].time.getUTCFullYear(), 2025)

    const mdPages = md.parsePagesFromHtml($md)
    assert.deepEqual(mdPages, ['https://cat-300.com/p1.jpg'])

    console.log('PASS: MangaThemesia & Madara parser tests')
}

testBundles()
testSharedUtils()
testThemeParsers()
console.log('ALL VERIFICATION CHECKS PASSED!')
