import { Response } from '@paperback/types'
import { Cheerio } from 'cheerio'

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_LOOKUP = new Uint8Array(256).fill(255)
for (let i = 0; i < B64_CHARS.length; i++) {
    B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i
}

/**
 * Pure-JS Base64 decoder (safe in iOS JavaScriptCore without Node Buffer/atob).
 */
export function base64ToBytes(input: string): Uint8Array {
    const clean = input.replace(/-/g, '+').replace(/_/g, '/').replace(/[\s=]/g, '')
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
    let outIdx = 0
    for (let i = 0; i < clean.length; i += 4) {
        const c0 = B64_LOOKUP[clean.charCodeAt(i)] ?? 255
        const c1 = B64_LOOKUP[clean.charCodeAt(i + 1)] ?? 255
        const c2 = i + 2 < clean.length ? (B64_LOOKUP[clean.charCodeAt(i + 2)] ?? 255) : 0
        const c3 = i + 3 < clean.length ? (B64_LOOKUP[clean.charCodeAt(i + 3)] ?? 255) : 0
        if (c0 === 255 || c1 === 255) break

        out[outIdx++] = (c0 << 2) | (c1 >> 4)
        if (i + 2 < clean.length && c2 !== 255) {
            out[outIdx++] = ((c1 & 0x0f) << 4) | (c2 >> 2)
        }
        if (i + 3 < clean.length && c3 !== 255) {
            out[outIdx++] = ((c2 & 0x03) << 6) | c3
        }
    }
    return out.subarray(0, outIdx)
}

/**
 * Pure-JS UTF-8 decoder (safe in iOS JavaScriptCore without Node Buffer/TextDecoder).
 */
export function bytesToUtf8(bytes: Uint8Array): string {
    let out = ''
    let i = 0
    while (i < bytes.length) {
        const b0 = bytes[i++] ?? 0
        if (b0 < 0x80) {
            out += String.fromCharCode(b0)
        } else if ((b0 & 0xe0) === 0xc0) {
            const b1 = bytes[i++] ?? 0
            out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f))
        } else if ((b0 & 0xf0) === 0xe0) {
            const b1 = bytes[i++] ?? 0
            const b2 = bytes[i++] ?? 0
            out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f))
        } else {
            const b1 = bytes[i++] ?? 0
            const b2 = bytes[i++] ?? 0
            const b3 = bytes[i++] ?? 0
            const cp = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000
            out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
        }
    }
    return out
}

/**
 * Decodes Base64 + repeating-key XOR into JSON (used by Manga168 `v=2` endpoint).
 */
export function xorDecodeBase64Json<T>(b64: string, key: string): T {
    const bytes = base64ToBytes(b64)
    const keyBytes: number[] = []
    for (let i = 0; i < key.length; i++) {
        keyBytes.push(key.charCodeAt(i) & 0xff)
    }
    if (keyBytes.length === 0) {
        throw new Error('XOR key must not be empty')
    }
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = (bytes[i] ?? 0) ^ (keyBytes[i % keyBytes.length] ?? 0)
    }
    return JSON.parse(bytesToUtf8(bytes)) as T
}

/**
 * Resolves a possibly relative URL against `baseUrl` without relying on global `URL`.
 */
export function resolveUrl(baseUrl: string, raw: string | undefined): string {
    const trimmed = (raw ?? '').trim()
    if (!trimmed) return ''
    if (/^https?:\/\//i.test(trimmed)) return trimmed
    const schemeMatch = baseUrl.match(/^(https?:)\/\//i)
    const scheme = schemeMatch?.[1] ?? 'https:'
    if (trimmed.startsWith('//')) return `${scheme}${trimmed}`

    const originMatch = baseUrl.match(/^(https?:\/\/[^/?#]+)/i)
    const origin = originMatch?.[1] ?? baseUrl.replace(/\/+$/, '')
    if (trimmed.startsWith('/')) return `${origin}${trimmed}`
    return `${origin}/${trimmed.replace(/^\.\//, '')}`
}

/**
 * Strips protocol and domain from a URL, leaving a leading-slash path (plus query if present).
 */
export function stripDomain(baseUrl: string, rawUrl: string): string {
    const abs = resolveUrl(baseUrl, rawUrl)
    const stripped = abs.replace(/^https?:\/\/[^/]+/i, '')
    return stripped || '/'
}

/**
 * Extracts the best non-placeholder image URL from a Cheerio element.
 */
export function imgSrc($el: Cheerio<any>, baseUrl: string): string {
    const candidates = [
        $el.attr('data-lazy-src'),
        $el.attr('data-src'),
        $el.attr('data-cfsrc'),
        $el.attr('data-original'),
        $el.attr('srcset')?.split(',')[0]?.trim().split(/\s+/)[0],
        $el.attr('src'),
    ]
    for (const c of candidates) {
        const v = (c ?? '').trim()
        if (!v || v.startsWith('data:image/')) continue
        return resolveUrl(baseUrl, v)
    }
    return ''
}

const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
}

export function decodeHtmlEntities(input: string): string {
    return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
            const code = parseInt(entity.slice(2), 16)
            return Number.isFinite(code) ? String.fromCodePoint(code) : full
        }
        if (entity.startsWith('#')) {
            const code = parseInt(entity.slice(1), 10)
            return Number.isFinite(code) ? String.fromCodePoint(code) : full
        }
        return NAMED_ENTITIES[entity.toLowerCase()] ?? full
    })
}

const MONTHS: Record<string, number> = {
    // English full & abbrev
    january: 0, jan: 0,
    february: 1, feb: 1,
    march: 2, mar: 2,
    april: 3, apr: 3,
    may: 4,
    june: 5, jun: 5,
    july: 6, jul: 6,
    august: 7, aug: 7,
    september: 8, sep: 8, sept: 8,
    october: 9, oct: 9,
    november: 10, nov: 10,
    december: 11, dec: 11,
    // Thai full
    'มกราคม': 0,
    'กุมภาพันธ์': 1,
    'มีนาคม': 2,
    'เมษายน': 3,
    'พฤษภาคม': 4,
    'มิถุนายน': 5,
    'กรกฎาคม': 6,
    'สิงหาคม': 7,
    'กันยายน': 8,
    'ตุลาคม': 9,
    'พฤศจิกายน': 10,
    'ธันวาคม': 11,
    // Thai abbrev
    'ม.ค.': 0, 'ม.ค': 0,
    'ก.พ.': 1, 'ก.พ': 1,
    'มี.ค.': 2, 'มี.ค': 2,
    'เม.ย.': 3, 'เม.ย': 3,
    'พ.ค.': 4, 'พ.ค': 4,
    'มิ.ย.': 5, 'มิ.ย': 5,
    'ก.ค.': 6, 'ก.ค': 6,
    'ส.ค.': 7, 'ส.ค': 7,
    'ก.ย.': 8, 'ก.ย': 8,
    'ต.ค.': 9, 'ต.ค': 9,
    'พ.ย.': 10, 'พ.ย': 10,
    'ธ.ค.': 11, 'ธ.ค': 11,
}

/**
 * Parses Thai (including Buddhist Era years > 2400), English, relative, and ISO dates.
 */
export function parseThaiDate(raw: string | undefined): Date {
    const s = (raw ?? '').trim()
    if (!s) return new Date(0)

    // Relative Thai / English
    const lower = s.toLowerCase()
    const now = Date.now()
    if (lower.includes('วันนี้') || lower === 'today' || lower.includes('just now') || lower.includes('เมื่อสักครู่')) {
        return new Date(now)
    }
    if (lower.includes('เมื่อวาน') || lower === 'yesterday') {
        return new Date(now - 86400_000)
    }
    const relMatch = lower.match(/(\d+)\s*(วินาที|นาที|ชั่วโมง|วัน|สัปดาห์|เดือน|ปี|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|months?|years?)/)
    if (relMatch) {
        const amount = parseInt(relMatch[1] ?? '0', 10)
        const unit = relMatch[2] ?? ''
        let ms = 0
        if (/^(วินาที|sec)/.test(unit)) ms = amount * 1000
        else if (/^(นาที|min)/.test(unit)) ms = amount * 60_000
        else if (/^(ชั่วโมง|hr|hour)/.test(unit)) ms = amount * 3_600_000
        else if (/^(วัน|day)/.test(unit)) ms = amount * 86_400_000
        else if (/^(สัปดาห์|week)/.test(unit)) ms = amount * 7 * 86_400_000
        else if (/^(เดือน|month)/.test(unit)) ms = amount * 30 * 86_400_000
        else if (/^(ปี|year)/.test(unit)) ms = amount * 365 * 86_400_000
        if (ms > 0) return new Date(now - ms)
    }

    // ISO-8601 or YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        const d = new Date(s)
        if (!Number.isNaN(d.getTime())) {
            if (d.getUTCFullYear() > 2400) {
                d.setUTCFullYear(d.getUTCFullYear() - 543)
            }
            return d
        }
    }

    // DD/MM/YYYY or DD-MM-YYYY
    const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/)
    if (slashMatch) {
        const day = parseInt(slashMatch[1] ?? '1', 10)
        const month = parseInt(slashMatch[2] ?? '1', 10) - 1
        let year = parseInt(slashMatch[3] ?? '1970', 10)
        if (year < 100) year += 2000
        if (year > 2400) year -= 543
        return new Date(Date.UTC(year, month, day))
    }

    // Named month: "d MMMM yyyy" or "MMMM d, yyyy"
    const cleaned = s.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
    const tokens = cleaned.split(' ')
    if (tokens.length >= 3) {
        // Check token[0] is day (d MMMM yyyy) vs token[0] is month (MMMM d yyyy)
        const t0 = tokens[0] ?? ''
        const t1 = tokens[1] ?? ''
        const t2 = tokens[2] ?? ''
        const m0 = MONTHS[t0.toLowerCase()]
        const m1 = MONTHS[t1.toLowerCase()]
        if (m1 !== undefined && /^\d{1,2}$/.test(t0) && /^\d{2,4}$/.test(t2)) {
            let year = parseInt(t2, 10)
            if (year > 2400) year -= 543
            return new Date(Date.UTC(year, m1, parseInt(t0, 10)))
        }
        if (m0 !== undefined && /^\d{1,2}$/.test(t1) && /^\d{2,4}$/.test(t2)) {
            let year = parseInt(t2, 10)
            if (year > 2400) year -= 543
            return new Date(Date.UTC(year, m0, parseInt(t1, 10)))
        }
    }

    const fallback = new Date(s)
    if (!Number.isNaN(fallback.getTime())) {
        if (fallback.getUTCFullYear() > 2400) {
            fallback.setUTCFullYear(fallback.getUTCFullYear() - 543)
        }
        return fallback
    }
    return new Date(0)
}

export function normalizeStatus(raw: string | undefined): string {
    const s = (raw ?? '').trim().toLowerCase()
    if (!s) return 'Unknown'
    if (
        s.includes('ongoing') ||
        s.includes('on going') ||
        s.includes('updating') ||
        s.includes('ยังไม่จบ') ||
        s.includes('กำลังดำเนินการ') ||
        s.includes('กำลังอัปเดต') ||
        s.includes('กำลังแปล')
    ) {
        return 'Ongoing'
    }
    if (
        s.includes('completed') ||
        s.includes('complete') ||
        s.includes('finished') ||
        s.includes('one-shot') ||
        s.includes('จบแล้ว')
    ) {
        return 'Completed'
    }
    if (s.includes('hiatus') || s.includes('on hold') || s.includes('พัก')) {
        return 'Hiatus'
    }
    if (s.includes('cancel') || s.includes('dropped') || s.includes('discontinued') || s.includes('ยกเลิก')) {
        return 'Abandoned'
    }
    return 'Unknown'
}

export function checkCloudflareError(response: Response, sourceName: string): void {
    if (response.status === 503 || response.status === 403 || response.status === 429) {
        const body = response.data ?? ''
        if (
            response.status === 503 ||
            body.includes('cf-browser-verification') ||
            body.includes('Just a moment...') ||
            body.includes('Checking your browser') ||
            body.includes('challenge-platform')
        ) {
            throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to Settings > Sources > ${sourceName} and press Cloudflare Bypass`)
        }
    }
}

// --- Next.js App Router / RSC Flight Payload Extraction ---

function walkAndFind(
    node: unknown,
    predicate: (obj: Record<string, unknown>) => boolean
): unknown {
    if (node === null || typeof node !== 'object') return undefined
    if (Array.isArray(node)) {
        for (const item of node) {
            const found = walkAndFind(item, predicate)
            if (found !== undefined) return found
        }
        return undefined
    }
    const rec = node as Record<string, unknown>
    if (predicate(rec)) return rec
    for (const val of Object.values(rec)) {
        const found = walkAndFind(val, predicate)
        if (found !== undefined) return found
    }
    return undefined
}

function resolveFlightRefs(
    node: unknown,
    models: Map<string, unknown>,
    texts: Map<string, string>,
    seen: Set<string>
): unknown {
    if (typeof node === 'string') {
        if (node.startsWith('$$')) return node.slice(1)
        if (node === '$undefined') return null
        if (node.startsWith('$D')) return node.slice(2)
        if (node.startsWith('$n')) return node.slice(2)
        if (node.startsWith('$L') || node.startsWith('$@')) {
            const ref = node.slice(2)
            if (!seen.has(ref) && models.has(ref)) {
                seen.add(ref)
                const resolved = resolveFlightRefs(models.get(ref), models, texts, seen)
                seen.delete(ref)
                return resolved
            }
            return node
        }
        if (node.startsWith('$') && node.length > 1) {
            const body = node.slice(1)
            const colonIdx = body.indexOf(':')
            const ref = colonIdx >= 0 ? body.slice(0, colonIdx) : body
            if (/^[0-9a-fA-F]+$/.test(ref)) {
                if (texts.has(ref)) return texts.get(ref)
                if (!seen.has(ref) && models.has(ref)) {
                    seen.add(ref)
                    let target = resolveFlightRefs(models.get(ref), models, texts, seen)
                    seen.delete(ref)
                    if (colonIdx >= 0) {
                        const pathParts = body.slice(colonIdx + 1).split(':')
                        for (const part of pathParts) {
                            if (target !== null && typeof target === 'object') {
                                target = (target as Record<string, unknown>)[part]
                            } else {
                                target = undefined
                                break
                            }
                        }
                    }
                    return target
                }
            }
        }
        return node
    }
    if (Array.isArray(node)) {
        return node.map((item) => resolveFlightRefs(item, models, texts, seen))
    }
    if (node !== null && typeof node === 'object') {
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
            out[k] = resolveFlightRefs(v, models, texts, seen)
        }
        return out
    }
    return node
}

/**
 * Parses a raw Next.js RSC stream (`<hexId>:<json>` / `<hexId>:T<hexLen>,<text>`)
 * and returns the first resolved object matching `predicate`.
 */
export function extractNextJsRsc<T>(
    rscText: string,
    predicate: (obj: Record<string, unknown>) => boolean = () => true
): T | undefined {
    const models = new Map<string, unknown>()
    const texts = new Map<string, string>()
    const order: string[] = []

    let pos = 0
    const len = rscText.length
    while (pos < len) {
        const colon = rscText.indexOf(':', pos)
        if (colon === -1) break
        const id = rscText.slice(pos, colon).trim()
        const afterColon = colon + 1
        if (afterColon >= len) break

        // Check for ByteText chunk: T<hexLen>,<payload>
        if (rscText[afterColon] === 'T') {
            const comma = rscText.indexOf(',', afterColon + 1)
            if (comma !== -1) {
                const byteLen = parseInt(rscText.slice(afterColon + 1, comma), 16)
                if (Number.isFinite(byteLen) && byteLen >= 0) {
                    const textVal = rscText.slice(comma + 1, comma + 1 + byteLen)
                    texts.set(id, textVal)
                    pos = comma + 1 + byteLen
                    if (rscText[pos] === '\n') pos++
                    continue
                }
            }
        }

        const nl = rscText.indexOf('\n', afterColon)
        const lineEnd = nl === -1 ? len : nl
        const payload = rscText.slice(afterColon, lineEnd).trim()
        pos = nl === -1 ? len : nl + 1

        if (!payload) continue
        // Skip module import/hint rows like I[...], HL[...], E{...}
        const firstCh = payload[0]
        if (firstCh !== '{' && firstCh !== '[') continue
        try {
            const parsed = JSON.parse(payload)
            models.set(id, parsed)
            order.push(id)
        } catch {
            // Ignore malformed or partial lines
        }
    }

    for (const id of order) {
        const resolved = resolveFlightRefs(models.get(id), models, texts, new Set([id]))
        const found = walkAndFind(resolved, predicate)
        if (found !== undefined) return found as T
    }
    return undefined
}

/**
 * Extracts Next.js App Router `self.__next_f.push([1, "..."])` chunks (and `__NEXT_DATA__`)
 * from full HTML and returns the first object matching `predicate`.
 */
export function extractNextJsFromHtml<T>(
    html: string,
    predicate: (obj: Record<string, unknown>) => boolean = () => true
): T | undefined {
    // 1. Check classic Pages Router __NEXT_DATA__
    const nextDataMatch = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)
    if (nextDataMatch?.[1]) {
        try {
            const parsed = JSON.parse(nextDataMatch[1])
            const found = walkAndFind(parsed, predicate)
            if (found !== undefined) return found as T
        } catch {
            // Continue to __next_f
        }
    }

    // 2. Concatenate App Router self.__next_f.push([1, "..."]) string chunks
    let stream = ''
    const pushRegex = /self\.__next_f\.push\(\s*(\[[\s\S]*?\])\s*\)\s*;?/g
    let match: RegExpExecArray | null
    while ((match = pushRegex.exec(html)) !== null) {
        const arrText = match[1]
        if (!arrText) continue
        try {
            const arr = JSON.parse(arrText) as unknown[]
            if (Array.isArray(arr) && arr.length >= 2 && typeof arr[1] === 'string') {
                stream += arr[1]
            } else if (Array.isArray(arr) && arr.length >= 1) {
                const found = walkAndFind(arr, predicate)
                if (found !== undefined) return found as T
            }
        } catch {
            // Skip non-JSON chunk
        }
    }

    if (stream) {
        const found = extractNextJsRsc<T>(stream, predicate)
        if (found !== undefined) return found
    }

    return undefined
}
