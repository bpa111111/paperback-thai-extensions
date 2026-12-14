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
    Tag,
    TagSection,
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { CheerioAPI } from 'cheerio'
import {
    checkCloudflareError,
    decodeHtmlEntities,
    imgSrc,
    normalizeStatus,
    parseThaiDate,
    resolveUrl,
    stripDomain,
} from '../SharedUtils'

const BASE_URL = 'https://www.niceoppai.net'

const ORDER_OPTIONS: [string, string][] = [
    ['name-az', 'Name (A-Z)'],
    ['name-za', 'Name (Z-A)'],
    ['last-updated', 'Last Updated'],
    ['oldest-updated', 'Oldest Updated'],
    ['most-popular', 'Most Popular'],
    ['most-popular-weekly', 'Most Popular (Weekly)'],
    ['most-popular-monthly', 'Most Popular (Monthly)'],
    ['least-popular', 'Least Popular'],
    ['last-added', 'Last Added'],
    ['early-added', 'Early Added'],
    ['top-rating', 'Top Rating'],
    ['lowest-rating', 'Lowest Rating'],
]

export const NiceoppaiInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Niceoppai',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Niceoppai (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface NiceoppaiMetadata {
    page?: number
}

export class Niceoppai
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
                checkCloudflareError(response, 'Niceoppai')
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
        checkCloudflareError(res, 'Niceoppai')
        return cheerio.load(res.data ?? '')
    }

    private parseMangaList($: CheerioAPI): { items: PartialSourceManga[]; hasNext: boolean } {
        const items: PartialSourceManga[] = []
        const seen = new Set<string>()

        $('div.fcard').each((_, el) => {
            const $el = $(el)
            const $link = $el.find('a.fcard__title').first()
            const href = $link.attr('href')
            if (!href) return
            const mangaId = stripDomain(BASE_URL, href)
            if (!mangaId || seen.has(mangaId)) return
            seen.add(mangaId)

            const title = decodeHtmlEntities($link.text().trim())
            if (!title) return
            const image = imgSrc($el.find('img.cover__img').first(), BASE_URL)
            items.push(App.createPartialSourceManga({ mangaId, image, title }))
        })

        let hasNext = false
        $('ul.pgg li a').each((_, el) => {
            if ($(el).text().trim() === 'Next') {
                hasNext = true
                return false
            }
            return true
        })

        return { items, hasNext }
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popSec = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยมรายเดือน (Popular)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true,
        })
        const latSec = App.createHomeSection({
            id: 'latest',
            title: 'อัปเดตล่าสุด (Latest)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true,
        })
        sectionCallback(popSec)
        sectionCallback(latSec)

        const [$pop, $lat] = await Promise.all([
            this.fetchDoc(`${BASE_URL}/manga_list/all/any/most-popular-monthly/1`),
            this.fetchDoc(`${BASE_URL}/manga_list/all/any/last-updated/1`),
        ])

        const pop = this.parseMangaList($pop)
        popSec.items = pop.items
        popSec.containsMoreItems = pop.hasNext
        sectionCallback(popSec)

        const lat = this.parseMangaList($lat)
        latSec.items = lat.items
        latSec.containsMoreItems = lat.hasNext
        sectionCallback(latSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: NiceoppaiMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const order = homepageSectionId === 'popular' ? 'most-popular-monthly' : 'last-updated'
        const $ = await this.fetchDoc(`${BASE_URL}/manga_list/all/any/${order}/${page}`)
        const { items, hasNext } = this.parseMangaList($)
        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        return [
            App.createTagSection({
                id: 'order',
                label: 'Order By เรียงตาม',
                tags: ORDER_OPTIONS.map(([id, label]) => App.createTag({ id, label })),
            }),
        ]
    }

    async getSearchResults(query: SearchRequest, metadata: NiceoppaiMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const q = (query.title ?? '').trim()
        const orderBy = query.includedTags?.[0]?.id ?? 'name-az'
        const url = q
            ? `${BASE_URL}/manga_list/search/${encodeURIComponent(q)}/${orderBy}/${page}`
            : `${BASE_URL}/manga_list/all/any/${orderBy}/${page}`

        const $ = await this.fetchDoc(url)
        const { items, hasNext } = this.parseMangaList($)
        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const $ = await this.fetchDoc(resolveUrl(BASE_URL, mangaId))
        const $info = $('div.series__info').first()
        const title = decodeHtmlEntities($info.find('h1').first().text().trim() || 'Unknown')

        const findFact = (label: string) =>
            $info
                .find('div.fact')
                .filter((_, el) => $(el).find('span').first().text().trim() === label)
                .first()

        const author = decodeHtmlEntities(findFact('ผู้แต่ง').find('b a').first().text().trim())
        const statusRaw = findFact('สถานะ').find('b').first().text().trim()
        const status = normalizeStatus(statusRaw)
        const desc = decodeHtmlEntities($info.find('p.series__syn').first().text().trim())
        const image = imgSrc($('div.series__cover img.cover__img').first(), BASE_URL)

        const tags: Tag[] = []
        $info.find('div.series__genres a.chip--genre').each((_, el) => {
            const label = decodeHtmlEntities($(el).text().trim())
            if (label) {
                tags.push(App.createTag({ id: label.toLowerCase(), label }))
            }
        })

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [title],
                image,
                author,
                artist: author,
                desc,
                status,
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    private parseChapterRows($: CheerioAPI): Chapter[] {
        const list: Chapter[] = []
        const rows = $('a.chrow').toArray()
        rows.forEach((el, idx) => {
            const $el = $(el)
            const href = $el.attr('href')
            if (!href) return
            const chapterId = stripDomain(BASE_URL, href)
            const dataCh = $el.attr('data-ch') ?? ''
            const numMatch = dataCh.match(/^\d+(?:\.\d+)?/)
            const numStr = numMatch?.[0] ?? dataCh
            const rawTitle = decodeHtmlEntities(
                $el.find('div.chrow__t').first().clone().children().remove().end().text().trim()
            )
            const name = !rawTitle || rawTitle === numStr ? `ตอนที่ ${numStr}` : `ตอนที่ ${numStr} - ${rawTitle}`
            const dateStr = $el.find('div.chrow__d').first().text().trim()
            const chapNum = parseFloat(numStr)

            list.push(
                App.createChapter({
                    id: chapterId,
                    name,
                    chapNum: Number.isFinite(chapNum) ? chapNum : rows.length - idx,
                    langCode: '🇹🇭',
                    time: parseThaiDate(dateStr),
                })
            )
        })
        return list
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const $first = await this.fetchDoc(resolveUrl(BASE_URL, mangaId))
        const pageUrls: string[] = []
        const seen = new Set<string>()

        $first('ul.pgg li a').each((_, el) => {
            const text = $first(el).text().trim()
            const href = $first(el).attr('href')
            if (/^\d+$/.test(text) && href) {
                const abs = resolveUrl(BASE_URL, href)
                if (!seen.has(abs)) {
                    seen.add(abs)
                    pageUrls.push(abs)
                }
            }
        })

        let chapters: Chapter[]
        if (pageUrls.length === 0) {
            chapters = this.parseChapterRows($first)
        } else {
            const docs = await Promise.all(pageUrls.map((u) => this.fetchDoc(u)))
            chapters = docs.flatMap(($d) => this.parseChapterRows($d))
        }

        const total = chapters.length
        return chapters.map((c, idx) => {
            c.sortingIndex = total - idx
            return c
        })
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const $ = await this.fetchDoc(resolveUrl(BASE_URL, chapterId))
        const pages: string[] = []
        $('#image-container > center > img').each((_, el) => {
            const src = imgSrc($(el), BASE_URL)
            if (src) pages.push(src)
        })
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages,
        })
    }
}
