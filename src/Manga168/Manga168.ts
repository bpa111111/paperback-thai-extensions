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
import {
    checkCloudflareError,
    extractNextJsFromHtml,
    normalizeStatus,
    parseThaiDate,
    resolveUrl,
    xorDecodeBase64Json,
} from '../SharedUtils'

const BASE_URL = 'https://manga168x.com'
const SEARCH_PAGE_SIZE = 20

const GENRES = [
    'Action ต่อสู้',
    'Adult ผู้ใหญ่',
    'Adventure ผจญภัย',
    'Comedy ตลก',
    'Doujin โดจิน',
    'Drama ดราม่า',
    'Ecchi ลามก',
    'Fantasy แฟนตาซี',
    'Gender Bender',
    'Harem',
    'Hentai',
    'Historical ย้อนยุค',
    'Horror สยองขวัญ',
    'Isekai ต่างโลก',
    'Josei โจเซย์',
    'Manhua มังฮัว',
    'Manhwa มังฮวา',
    'Martial Arts จอมยุทธ์',
    'Mature ผู้ใหญ่',
    'Mystery ลึกลับ',
    'Psychological จิตวิทยา',
    'Romance โรแมนซ์',
    'School Life ชีวิตประจำวัน',
    'Sci-fi ไซ-ไฟ',
    'Seinen เซ็นเน็น',
    'Shoujo โชโจ',
    'Shoujo Ai',
    'Shounen โชเน็น',
    'Shounen Ai',
    'Slice of Life ชีวิตประจำวัน',
    'Smut',
    'Sports',
    'Supernatural เหนือธรรมชาติ',
    'Tragedy โศกนาฏกรรม',
    'Yaoi',
    'Yuri',
]

export const Manga168Info: SourceInfo = {
    version: '1.0.0',
    name: 'Manga168',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Manga168 (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface Manga168Metadata {
    page?: number
}

interface ApiMangaDto {
    id: string
    slug: string
    title: string
    coverImage?: string | null
}

interface SeriesChapterDto {
    id: string
    title?: string | null
    number?: number | null
    updatedAt?: string | null
}

interface SeriesDto {
    id: string
    slug: string
    title: string
    coverImage?: string | null
    author?: string | null
    description?: string | null
    genres?: string[]
    status?: string | null
    updatedAt?: string | null
    views?: string | number | null
    chapters?: SeriesChapterDto[]
}

export class Manga168
implements
        ChapterProviding,
        HomePageSectionsProviding,
        MangaProviding,
        SearchResultsProviding,
        CloudflareBypassRequestProviding {
    requestManager = App.createRequestManager({
        requestsPerSecond: 3,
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
                checkCloudflareError(response, 'Manga168')
                return response
            },
        },
    })

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({ url: `${BASE_URL}/`, method: 'GET' })
    }

    getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/manga/${mangaId}`
    }

    private async fetchText(url: string): Promise<string> {
        const req = App.createRequest({ url, method: 'GET' })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'Manga168')
        return res.data ?? ''
    }

    private toPartial(m: ApiMangaDto | SeriesDto) {
        return App.createPartialSourceManga({
            mangaId: m.slug,
            title: m.title,
            image: m.coverImage ? resolveUrl(BASE_URL, m.coverImage) : '',
        })
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popSec = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยมประจำสัปดาห์ (Popular)',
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

        const [popJson, latJson] = await Promise.all([
            this.fetchText(`${BASE_URL}/api/manga/daily-popular?period=weekly`),
            this.fetchText(`${BASE_URL}/api/manga/mangas?page=1`),
        ])

        const popDto = JSON.parse(popJson || '{}') as { data?: ApiMangaDto[] }
        popSec.items = (popDto.data ?? []).map((m) => this.toPartial(m))
        sectionCallback(popSec)

        const latDto = JSON.parse(latJson || '{}') as { pagecount?: string; data?: ApiMangaDto[] }
        latSec.items = (latDto.data ?? []).map((m) => this.toPartial(m))
        latSec.containsMoreItems = 1 < Number(latDto.pagecount ?? '1')
        sectionCallback(latSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: Manga168Metadata | undefined): Promise<PagedResults> {
        if (homepageSectionId !== 'latest') {
            return App.createPagedResults({ results: [] })
        }
        const page = metadata?.page ?? 1
        const latJson = await this.fetchText(`${BASE_URL}/api/manga/mangas?page=${page}`)
        const dto = JSON.parse(latJson || '{}') as { pagecount?: string; data?: ApiMangaDto[] }
        const hasNext = page < Number(dto.pagecount ?? String(page))
        return App.createPagedResults({
            results: (dto.data ?? []).map((m) => this.toPartial(m)),
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        return [
            App.createTagSection({
                id: 'status',
                label: 'สถานะ (Status)',
                tags: [
                    App.createTag({ id: 'status:ongoing', label: 'Ongoing' }),
                    App.createTag({ id: 'status:completed', label: 'Completed' }),
                    App.createTag({ id: 'status:hiatus', label: 'On hiatus' }),
                ],
            }),
            App.createTagSection({
                id: 'genre',
                label: 'หมวดหมู่ (Genre)',
                tags: GENRES.map((g) => App.createTag({ id: `genre:${g}`, label: g })),
            }),
        ]
    }

    async getSearchResults(query: SearchRequest, metadata: Manga168Metadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const html = await this.fetchText(`${BASE_URL}/manga`)
        const payload = extractNextJsFromHtml<{ series?: SeriesDto[] }>(
            html,
            (obj) => Array.isArray(obj['series'])
        )
        let entries = payload?.series ?? []

        const q = (query.title ?? '').trim().toLowerCase()
        if (q) {
            const slugQ = q.replace(/\s+/g, '-')
            entries = entries.filter(
                (s) => s.title.toLowerCase().includes(q) || s.slug.toLowerCase().includes(slugQ)
            )
        }

        for (const tag of query.includedTags ?? []) {
            if (tag.id.startsWith('genre:')) {
                const g = tag.id.slice('genre:'.length)
                entries = entries.filter((s) => (s.genres ?? []).includes(g))
            } else if (tag.id.startsWith('status:')) {
                const st = tag.id.slice('status:'.length)
                entries = entries.filter((s) => {
                    const low = (s.status ?? '').toLowerCase()
                    return st === 'hiatus' ? low === 'hiatus' || low === 'dropped' : low === st
                })
            }
        }

        entries = entries.slice().sort((a, b) => {
            const ta = a.updatedAt ? parseThaiDate(a.updatedAt).getTime() : 0
            const tb = b.updatedAt ? parseThaiDate(b.updatedAt).getTime() : 0
            return tb - ta
        })

        const start = (page - 1) * SEARCH_PAGE_SIZE
        const paged = entries.slice(start, start + SEARCH_PAGE_SIZE)
        return App.createPagedResults({
            results: paged.map((m) => this.toPartial(m)),
            metadata: entries.length > page * SEARCH_PAGE_SIZE ? { page: page + 1 } : undefined,
        })
    }

    private async fetchSeries(slug: string): Promise<SeriesDto | undefined> {
        const html = await this.fetchText(`${BASE_URL}/manga/${encodeURIComponent(slug)}`)
        const payload = extractNextJsFromHtml<{ series?: SeriesDto[] }>(
            html,
            (obj) => Array.isArray(obj['series'])
        )
        return payload?.series?.find((s) => s.slug === slug) ?? payload?.series?.[0]
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const series = await this.fetchSeries(mangaId)
        if (!series) {
            throw new Error(`Series ${mangaId} not found`)
        }
        const tags: Tag[] = (series.genres ?? [])
            .filter((g) => g.trim().length > 0)
            .map((g) => App.createTag({ id: g.toLowerCase(), label: g }))

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [series.title],
                image: series.coverImage ? resolveUrl(BASE_URL, series.coverImage) : '',
                author: series.author ?? '',
                artist: series.author ?? '',
                desc: series.description ?? '',
                status: normalizeStatus(series.status ?? undefined),
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    private displayNum(n: number): string {
        return n % 1 === 0 ? String(Math.trunc(n)) : String(n)
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const series = await this.fetchSeries(mangaId)
        if (!series) return []

        const valid = (series.chapters ?? []).filter(
            (ch) => ch.id && ch.number !== null && ch.number !== undefined
        )
        valid.sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
        const total = valid.length

        return valid.map((ch, idx) => {
            const num = ch.number ?? 0
            const numStr = this.displayNum(num)
            return App.createChapter({
                id: `${series.id}|${numStr}`,
                name: ch.title && ch.title.trim() ? ch.title : `Chapter ${numStr}`,
                chapNum: num,
                langCode: '🇹🇭',
                time: parseThaiDate(ch.updatedAt ?? undefined),
                sortingIndex: total - idx,
            })
        })
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const [seriesId, numStr] = chapterId.split('|')
        if (!seriesId || !numStr) {
            throw new Error('Invalid chapterId; please refresh chapter list')
        }
        const jsonText = await this.fetchText(
            `${BASE_URL}/api/manga/mangas/${encodeURIComponent(seriesId)}/${encodeURIComponent(numStr)}/images?v=2`
        )
        const dto = JSON.parse(jsonText || '{}') as { data?: string[]; p?: string }
        let pages: string[] = []
        if (Array.isArray(dto.data) && dto.data.length > 0) {
            pages = dto.data
        } else if (dto.p) {
            pages = xorDecodeBase64Json<string[]>(dto.p, `mf7:${seriesId}:${numStr}`)
        }

        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages: pages.filter((u) => Boolean(u && u.trim())).map((u) => resolveUrl(BASE_URL, u)),
        })
    }
}
