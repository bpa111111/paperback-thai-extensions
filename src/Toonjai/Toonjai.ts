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
import {
    checkCloudflareError,
    extractNextJsRsc,
    normalizeStatus,
    parseThaiDate,
    resolveUrl,
} from '../SharedUtils'

const BASE_URL = 'https://toonjai.com'

const CATEGORIES: [string, string][] = [
    ['action', 'ต่อสู้'],
    ['adult', 'ผู้ใหญ่'],
    ['adventure', 'ผจญภัย'],
    ['comedy', 'ตลก'],
    ['doujin', 'โดจิน'],
    ['drama', 'ดราม่า'],
    ['ecchi', 'ลามก'],
    ['fantasy', 'แฟนตาซี'],
    ['isekai', 'ต่างโลก'],
    ['manga', 'มังงะญี่ปุ่น'],
    ['manhua', 'มังงะจีน'],
    ['manhwa', 'มังงะเกาหลี'],
    ['recommends', 'มังงะแนะนำ'],
    ['romance', 'โรแมนติก'],
    ['sci-fi', 'ไซไฟ'],
    ['tensei', 'เกิดใหม่'],
    ['yaoi', 'มังงะวาย'],
]

export const ToonjaiInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Toonjai',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Toonjai (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface ToonjaiMetadata {
    page?: number
}

interface ContentDto {
    name: string
    slug: string
    description?: string | null
    ageRating?: string | null
    thumbnailImage?: string | null
    completionStatus?: string | null
    genres?: { name: string }[]
    episodes?: { no: number; name?: string | null; publishedAt?: string | null }[]
}

export class Toonjai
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
                checkCloudflareError(response, 'Toonjai')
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

    private async getRsc(path: string, query: Record<string, string> = {}): Promise<string> {
        const params = Object.entries(query)
            .filter(([, v]) => v !== '')
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        params.push('_rsc=')
        const url = `${BASE_URL}${path}?${params.join('&')}`
        const req = App.createRequest({
            url,
            method: 'GET',
            headers: { RSC: '1' },
        })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'Toonjai')
        return res.data ?? ''
    }

    private async fetchList(path: string, page: number, q = ''): Promise<{ items: PartialSourceManga[]; hasNext: boolean }> {
        const query: Record<string, string> = {}
        if (q) query['q'] = q
        if (page > 1) query['page'] = String(page)
        const rsc = await this.getRsc(path, query)

        const dto = extractNextJsRsc<{ items?: ContentDto[] }>(
            rsc,
            (obj) => Array.isArray(obj['items'])
        )
        const items = (dto?.items ?? []).map((item) =>
            App.createPartialSourceManga({
                mangaId: item.slug,
                title: item.name,
                image: item.thumbnailImage ? resolveUrl(BASE_URL, item.thumbnailImage) : '',
            })
        )
        const hasNext =
            extractNextJsRsc(rsc, (obj) => obj['aria-label'] === 'หน้าถัดไป') !== undefined
        return { items, hasNext }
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
            this.fetchList('/popular', 1),
            this.fetchList('/latest', 1),
        ])
        popSec.items = pop.items
        popSec.containsMoreItems = pop.hasNext
        sectionCallback(popSec)

        latSec.items = lat.items
        latSec.containsMoreItems = lat.hasNext
        sectionCallback(latSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: ToonjaiMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const path = homepageSectionId === 'popular' ? '/popular' : '/latest'
        const { items, hasNext } = await this.fetchList(path, page)
        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        return [
            App.createTagSection({
                id: 'category',
                label: 'หมวดหมู่ (Categories)',
                tags: CATEGORIES.map(([id, label]) => App.createTag({ id, label })),
            }),
        ]
    }

    async getSearchResults(query: SearchRequest, metadata: ToonjaiMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const category = query.includedTags?.[0]?.id ?? ''
        const path = category ? `/categories/${category}` : '/latest'
        const { items, hasNext } = await this.fetchList(path, page, (query.title ?? '').trim())
        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    private async findContent(slug: string): Promise<ContentDto> {
        const rsc = await this.getRsc(`/content/${encodeURIComponent(slug)}`)
        const content = extractNextJsRsc<ContentDto>(
            rsc,
            (obj) => obj['slug'] === slug && Array.isArray(obj['episodes'])
        )
        if (!content) {
            throw new Error(`Content ${slug} not found`)
        }
        return content
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const content = await this.findContent(mangaId)
        const desc = content.description ? cheerio.load(content.description).text().trim() : ''
        const tags: Tag[] = (content.genres ?? []).map((g) => {
            const parts = g.name.split(' - ')
            const label = (parts[parts.length - 1] ?? g.name).trim()
            return App.createTag({ id: label.toLowerCase(), label })
        })

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [content.name],
                image: content.thumbnailImage ? resolveUrl(BASE_URL, content.thumbnailImage) : '',
                desc,
                status: normalizeStatus(content.completionStatus ?? undefined),
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const content = await this.findContent(mangaId)
        const locked = content.ageRating === 'R' || content.ageRating === 'NC'
        const eps = (content.episodes ?? []).slice().sort((a, b) => b.no - a.no)
        const total = eps.length

        return eps.map((ep, idx) => {
            const numStr = String(ep.no).replace(/\.0$/, '')
            const label = `ตอนที่ ${numStr}`
            const extra = ep.name && ep.name.trim() && ep.name.trim() !== label ? ` ${ep.name.trim()}` : ''
            const name = `${locked ? '🔒 ' : ''}${label}${extra}`

            return App.createChapter({
                id: locked ? `locked:${numStr}` : numStr,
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
        const rsc = await this.getRsc(`/content/${encodeURIComponent(mangaId)}/episode/${encodeURIComponent(chapterId)}`)
        const reader = extractNextJsRsc<{ images?: string[]; isRestricted?: boolean }>(
            rsc,
            (obj) => Array.isArray(obj['images'])
        )
        const pages = !reader || reader.isRestricted ? [] : (reader.images ?? [])
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages: pages.map((u) => resolveUrl(BASE_URL, u)),
        })
    }
}
