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
import {
    checkCloudflareError,
    decodeHtmlEntities,
    extractNextJsFromHtml,
    normalizeStatus,
    parseThaiDate,
} from '../SharedUtils'

const BASE_URL = 'https://whytoon.com'
const CDN_URL = 'https://storage.whytoon.com'
const PAGE_SIZE = 20

const GENRES: [string, string][] = [
    ['action', 'Action - แอ็คชั่น'],
    ['adult', 'Adult - ผู้ใหญ่'],
    ['adventure', 'Adventure - ผจญภัย'],
    ['comedy', 'Comedy - ตลก'],
    ['drama', 'Drama - ดราม่า'],
    ['ecchi', 'Ecchi - ลามก'],
    ['fantasy', 'Fantasy - แฟนตาซี'],
    ['isekai', 'Isekai - อิเซไก'],
    ['manga', 'Manga - มังงะญี่ปุ่น'],
    ['manhua', 'Manhua - มังงะจีน'],
    ['manhwa', 'Manhwa - มังงะเกาหลี'],
    ['recommends', 'Recommend - มังงะแนะนำ'],
    ['romance', 'Romance - โรแมนซ์'],
    ['sci-fi', 'Sci-Fi - ไซไฟ'],
    ['tensei', 'Tensei - เกิดใหม่'],
    ['yaoi', 'Yaoi - วาย / BL'],
]

export const WhyToonInfo: SourceInfo = {
    version: '1.0.0',
    name: 'WhyToon',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from WhyToon (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface WhyToonMetadata {
    page?: number
}

interface SearchDto {
    data: { name: string; slug: string; thumbnailImage?: string | null }[]
    pagination: { page: number; totalPages: number }
}

interface EpisodeDto {
    no: number
    name?: string | null
    publishedAt?: string | null
    premium?: boolean
}

export class WhyToon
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
                checkCloudflareError(response, 'WhyToon')
                return response
            },
        },
    })

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({ url: `${BASE_URL}/`, method: 'GET' })
    }

    getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/content/${mangaId}`
    }

    private async fetchText(url: string): Promise<string> {
        const req = App.createRequest({ url, method: 'GET' })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'WhyToon')
        return res.data ?? ''
    }

    private async searchTrpc(params: Record<string, unknown>): Promise<PagedResults> {
        const input = encodeURIComponent(JSON.stringify({ json: params }))
        const raw = await this.fetchText(`${BASE_URL}/api/trpc/content.search?input=${input}`)
        const parsed = JSON.parse(raw || '{}') as { result?: { data?: { json?: SearchDto } } }
        const searchDto = parsed.result?.data?.json
        if (!searchDto) {
            return App.createPagedResults({ results: [] })
        }

        const results = (searchDto.data ?? []).map((item) =>
            App.createPartialSourceManga({
                mangaId: item.slug,
                title: item.name,
                image: item.thumbnailImage ? `${CDN_URL}/${item.thumbnailImage.replace(/^\/+/, '')}` : '',
            })
        )
        const { page, totalPages } = searchDto.pagination
        return App.createPagedResults({
            results,
            metadata: page < totalPages ? { page: page + 1 } : undefined,
        })
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popSec = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยม (Popular)',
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

        const [pop, lat] = await Promise.all([
            this.searchTrpc({ sort: 'popularity', page: 1, limit: PAGE_SIZE }),
            this.searchTrpc({ sort: 'recent', page: 1, limit: PAGE_SIZE }),
        ])
        popSec.items = pop.results
        popSec.containsMoreItems = Boolean(pop.metadata)
        sectionCallback(popSec)

        latSec.items = lat.results
        latSec.containsMoreItems = Boolean(lat.metadata)
        sectionCallback(latSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: WhyToonMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const sort = homepageSectionId === 'popular' ? 'popularity' : 'recent'
        return this.searchTrpc({ sort, page, limit: PAGE_SIZE })
    }

    async getSearchTags(): Promise<TagSection[]> {
        return [
            App.createTagSection({
                id: 'sort',
                label: 'เรียงตาม (Sort)',
                tags: [
                    App.createTag({ id: 'sort:recent', label: 'ล่าสุด' }),
                    App.createTag({ id: 'sort:popularity', label: 'ยอดนิยม' }),
                    App.createTag({ id: 'sort:rating', label: 'คะแนนสูง' }),
                    App.createTag({ id: 'sort:alphabetical', label: 'A-Z' }),
                ],
            }),
            App.createTagSection({
                id: 'genre',
                label: 'หมวดหมู่ (Genre)',
                tags: GENRES.map(([id, label]) => App.createTag({ id: `genre:${id}`, label })),
            }),
            App.createTagSection({
                id: 'status',
                label: 'สถานะ (Status)',
                tags: [
                    App.createTag({ id: 'status:ONGOING', label: 'กำลังอัปเดต' }),
                    App.createTag({ id: 'status:COMPLETED', label: 'จบแล้ว' }),
                ],
            }),
            App.createTagSection({
                id: 'country',
                label: 'ประเทศ (Country)',
                tags: [
                    App.createTag({ id: 'country:jp', label: 'ญี่ปุ่น' }),
                    App.createTag({ id: 'country:kr', label: 'เกาหลี' }),
                    App.createTag({ id: 'country:cn', label: 'จีน' }),
                    App.createTag({ id: 'country:th', label: 'ไทย' }),
                ],
            }),
            App.createTagSection({
                id: 'age',
                label: 'เรทอายุ (Age Rating)',
                tags: [
                    App.createTag({ id: 'age:G', label: 'G' }),
                    App.createTag({ id: 'age:PG', label: 'PG' }),
                    App.createTag({ id: 'age:R', label: 'R' }),
                    App.createTag({ id: 'age:NC', label: 'NC-17' }),
                ],
            }),
        ]
    }

    async getSearchResults(query: SearchRequest, metadata: WhyToonMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const q = (query.title ?? '').trim() || undefined
        let sort: string | undefined
        let genre: string | undefined
        let completionStatus: string | undefined
        let countryOrigin: string | undefined
        let ageRating: string | undefined

        for (const tag of query.includedTags ?? []) {
            if (tag.id.startsWith('sort:')) sort = tag.id.slice(5)
            else if (tag.id.startsWith('genre:')) genre = tag.id.slice(6)
            else if (tag.id.startsWith('status:')) completionStatus = tag.id.slice(7)
            else if (tag.id.startsWith('country:')) countryOrigin = tag.id.slice(8)
            else if (tag.id.startsWith('age:')) ageRating = tag.id.slice(4)
        }

        const payload: Record<string, unknown> = {
            sort: sort ?? (q ? 'relevance' : 'recent'),
            page,
            limit: PAGE_SIZE,
        }
        if (q) payload['q'] = q
        if (genre) payload['genre'] = genre
        if (completionStatus) payload['completionStatus'] = completionStatus
        if (countryOrigin) payload['countryOrigin'] = countryOrigin
        if (ageRating) payload['ageRating'] = ageRating

        return this.searchTrpc(payload)
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const html = await this.fetchText(`${BASE_URL}/content/${encodeURIComponent(mangaId)}`)
        const $ = cheerio.load(html)
        const title = decodeHtmlEntities($('h1').first().text().trim() || 'Unknown')

        const coverSrc = $('img[src*="/_ndcovers/"]').first().attr('src') ?? ''
        const image = coverSrc.includes('/content/')
            ? `${CDN_URL}/content/${coverSrc.split('/content/')[1]?.split('?')[0] ?? ''}`
            : ''

        const tags: Tag[] = []
        $('h1 + div a[href^="/browse/"]').each((_, el) => {
            const label = decodeHtmlEntities($(el).text().trim())
            if (label) tags.push(App.createTag({ id: label.toLowerCase(), label }))
        })

        const infoValue = (label: string) =>
            $('span')
                .filter((_, el) => $(el).text().trim() === label)
                .first()
                .next()
                .text()
                .trim()

        const status = normalizeStatus(infoValue('สถานะ:'))
        const desc = decodeHtmlEntities($('h2:contains(เรื่องย่อ) + div').first().text().trim())

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [title],
                image,
                desc,
                status,
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const html = await this.fetchText(`${BASE_URL}/content/${encodeURIComponent(mangaId)}`)
        const dto = extractNextJsFromHtml<{ episodes?: EpisodeDto[] }>(
            html,
            (obj) => Array.isArray(obj['episodes']) && typeof obj['contentSlug'] === 'string'
        )
        const eps = (dto?.episodes ?? []).slice().sort((a, b) => b.no - a.no)
        const total = eps.length

        return eps.map((ep, idx) => {
            const numStr = String(ep.no).replace(/\.0$/, '')
            const extra = ep.name && ep.name.trim() ? ` • ${ep.name.trim()}` : ''
            const name = `${ep.premium ? '🔒 ' : ''}ตอนที่ ${numStr}${extra}`
            return App.createChapter({
                id: ep.premium ? `locked:${numStr}` : numStr,
                name,
                chapNum: ep.no,
                langCode: '🇹🇭',
                time: parseThaiDate(ep.publishedAt ?? undefined),
                sortingIndex: total - idx,
            })
        })
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        if (chapterId.startsWith('locked:')) {
            return App.createChapterDetails({ id: chapterId, mangaId, pages: [] })
        }
        const html = await this.fetchText(
            `${BASE_URL}/content/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`
        )
        const reader = extractNextJsFromHtml<{ data?: { images?: string[] } }>(
            html,
            (obj) =>
                typeof obj['slug'] === 'string' &&
                'no' in obj &&
                typeof obj['data'] === 'object' &&
                obj['data'] !== null
        )
        const pages = (reader?.data?.images ?? []).map((p) => `${CDN_URL}/${p.replace(/^\/+/, '')}`)
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages,
        })
    }
}
