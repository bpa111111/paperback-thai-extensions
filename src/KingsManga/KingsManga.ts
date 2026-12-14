import {
    BadgeColor,
    Chapter,
    ChapterDetails,
    ChapterProviding,
    CloudflareBypassRequestProviding,
    ContentRating,
    HomePageSectionsProviding,
    HomeSection,
    HomeSectionType,
    MangaProviding,
    PagedResults,
    PartialSourceManga,
    Request,
    Response,
    SearchRequest,
    SearchResultsProviding,
    SourceInfo,
    SourceIntents,
    SourceManga,
    TagSection,
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { CheerioAPI } from 'cheerio'
import {
    checkCloudflareError,
    decodeHtmlEntities,
    imgSrc,
    resolveUrl,
    stripDomain,
} from '../SharedUtils'

const BASE_URL = 'https://www.kingsmanga.net'
const PAGE_SIZE = 24

export const KingsMangaInfo: SourceInfo = {
    version: '1.0.0',
    name: 'KingsManga',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from KingsManga (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface KingsMetadata {
    page?: number
}

export class KingsManga
implements
        ChapterProviding,
        HomePageSectionsProviding,
        MangaProviding,
        SearchResultsProviding,
        CloudflareBypassRequestProviding {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                request.headers = {
                    ...(request.headers ?? {}),
                    'user-agent': await this.requestManager.getDefaultUserAgent(),
                    referer: `${BASE_URL}/`,
                }
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => {
                checkCloudflareError(response, 'KingsManga')
                return response
            },
        },
    })

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({ url: `${BASE_URL}/`, method: 'GET' })
    }

    getMangaShareUrl(mangaId: string): string {
        return resolveUrl(BASE_URL, mangaId)
    }

    private async fetchDoc(url: string): Promise<CheerioAPI> {
        const req = App.createRequest({ url, method: 'GET' })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'KingsManga')
        return cheerio.load(res.data ?? '')
    }

    private parseUpdates($: CheerioAPI): { items: PartialSourceManga[]; hasNext: boolean } {
        const items: PartialSourceManga[] = []
        const seen = new Set<string>()

        $('.post-body-alignment').each((_, el) => {
            const $el = $(el)
            const $series = $el.find('a.post-footer-category').first()
            const href = $series.attr('href')
            if (!href) return
            const mangaId = stripDomain(BASE_URL, href)
            if (!mangaId || seen.has(mangaId)) return
            seen.add(mangaId)

            const title = decodeHtmlEntities($series.text().trim())
            if (!title) return

            const dataBg = $el.find('.home-box[data-bg]').first().attr('data-bg') ?? ''
            const bgMatch = dataBg.match(/url\((.+)\)/)
            const image = bgMatch?.[1] ? resolveUrl(BASE_URL, bgMatch[1].replace(/^['"]|['"]$/g, '')) : ''

            items.push(App.createPartialSourceManga({ mangaId, image, title }))
        })

        const hasNext = $('.wp-pagenavi a.nextpostslink').length > 0
        return { items, hasNext }
    }

    private async fetchUpdates(subPath: string, page: number): Promise<PagedResults> {
        let url = BASE_URL
        if (subPath) url += `/${subPath.replace(/^\/+|\/+$/g, '')}`
        if (page > 1) url += `/page/${page}/`
        else url += '/'

        const $ = await this.fetchDoc(url)
        const { items, hasNext } = this.parseUpdates($)
        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popSec = App.createHomeSection({
            id: 'popular',
            title: 'การ์ตูนฮิต (Popular)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: false,
        })
        const latSec = App.createHomeSection({
            id: 'latest',
            title: 'อัปเดตล่าสุด (Latest)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true,
        })
        sectionCallback(popSec)
        sectionCallback(latSec)

        const [$hot, $lat] = await Promise.all([
            this.fetchDoc(`${BASE_URL}/hot-manga/`),
            this.fetchDoc(`${BASE_URL}/`),
        ])

        const popItems: PartialSourceManga[] = []
        const seenPop = new Set<string>()
        $hot('#manga .list-group a[href*="/manga/"]').each((_, el) => {
            const $el = $hot(el)
            const href = $el.attr('href')
            if (!href) return
            const mangaId = stripDomain(BASE_URL, href)
            if (!mangaId || seenPop.has(mangaId)) return
            seenPop.add(mangaId)
            const title = decodeHtmlEntities($el.text().trim())
            if (title) {
                popItems.push(App.createPartialSourceManga({ mangaId, image: '', title }))
            }
        })
        popSec.items = popItems
        sectionCallback(popSec)

        const lat = this.parseUpdates($lat)
        latSec.items = lat.items
        latSec.containsMoreItems = lat.hasNext
        sectionCallback(latSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: KingsMetadata | undefined): Promise<PagedResults> {
        if (homepageSectionId !== 'latest') {
            return App.createPagedResults({ results: [] })
        }
        return this.fetchUpdates('', metadata?.page ?? 1)
    }

    async getSearchTags(): Promise<TagSection[]> {
        return [
            App.createTagSection({
                id: 'updates',
                label: 'อัพเดท (เมื่อไม่พิมพ์คำค้น)',
                tags: [App.createTag({ id: 'h-manga-update/', label: 'การ์ตูน 18+' })],
            }),
        ]
    }

    async getSearchResults(query: SearchRequest, metadata: KingsMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const q = (query.title ?? '').trim()
        if (!q) {
            const subPath = query.includedTags?.[0]?.id ?? ''
            return this.fetchUpdates(subPath, page)
        }

        const url = `${BASE_URL}/wp-json/wp/v2/categories?search=${encodeURIComponent(q)}&per_page=${PAGE_SIZE}&page=${page}&_fields=name,link`
        const req = App.createRequest({ url, method: 'GET' })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'KingsManga')

        const headerKey = Object.keys(res.headers ?? {}).find((k) => k.toLowerCase() === 'x-wp-totalpages')
        const totalPages = headerKey ? parseInt(String(res.headers[headerKey] ?? '0'), 10) : 0
        const cats = JSON.parse(res.data ?? '[]') as { name: string; link: string }[]

        const results = cats.map((c) =>
            App.createPartialSourceManga({
                mangaId: stripDomain(BASE_URL, c.link),
                image: '',
                title: decodeHtmlEntities(c.name),
            })
        )

        return App.createPagedResults({
            results,
            metadata: page < totalPages ? { page: page + 1 } : undefined,
        })
    }

    private parseChapterLinks($: CheerioAPI): { chapterId: string; name: string }[] {
        const list: { chapterId: string; name: string }[] = []
        $('table.table tbody tr td a[href]').each((_, el) => {
            const href = $(el).attr('href')
            if (!href) return
            const chapterId = stripDomain(BASE_URL, href)
            const name = decodeHtmlEntities($(el).text().trim().replace(/^อ่าน\s*/, ''))
            list.push({ chapterId, name })
        })
        return list
    }

    private parsePageImages($: CheerioAPI): string[] {
        const pages: string[] = []
        $('.reader-content .post-content img[src]').each((_, el) => {
            const src = imgSrc($(el), BASE_URL)
            if (src) pages.push(src)
        })
        return pages
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const $ = await this.fetchDoc(resolveUrl(BASE_URL, mangaId))
        const title = decodeHtmlEntities($('h1.title-heading-left').first().text().trim() || 'Unknown')

        let desc = ''
        $('.panel-danger .panel-danger').each((_, el) => {
            const $panel = $(el)
            const heading = $panel.find('.panel-heading').first().text().trim()
            if (heading.startsWith('เรื่องย่อ')) {
                const body = $panel.find('.panel-body').first().text().trim()
                if (body && !body.startsWith('ไม่มีเรื่องย่อ')) {
                    desc = decodeHtmlEntities(body)
                }
                return false
            }
            return true
        })

        // Series covers are missing on the site; use the newest chapter's first page (matching keiyoushi)
        let image = ''
        const chapters = this.parseChapterLinks($)
        const newest = chapters[0]
        if (newest) {
            try {
                const $ch = await this.fetchDoc(resolveUrl(BASE_URL, newest.chapterId))
                image = this.parsePageImages($ch)[0] ?? ''
            } catch {
                // Leave cover empty if chapter fetch fails
            }
        }

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [title],
                image,
                desc,
                status: 'Unknown',
            }),
        })
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const $ = await this.fetchDoc(resolveUrl(BASE_URL, mangaId))
        const links = this.parseChapterLinks($)
        const total = links.length

        return links.map((ch, idx) => {
            const numMatch = ch.name.match(/(\d+(?:\.\d+)?)/)
            const chapNum = numMatch?.[1] ? parseFloat(numMatch[1]) : total - idx
            return App.createChapter({
                id: ch.chapterId,
                name: ch.name || `ตอนที่ ${total - idx}`,
                chapNum: Number.isFinite(chapNum) ? chapNum : total - idx,
                langCode: '🇹🇭',
                sortingIndex: total - idx,
            })
        })
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const $ = await this.fetchDoc(resolveUrl(BASE_URL, chapterId))
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages: this.parsePageImages($),
        })
    }
}
