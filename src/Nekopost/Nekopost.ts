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
} from '@paperback/types'
import CryptoJS from 'crypto-js'
import { checkCloudflareError, parseThaiDate } from '../SharedUtils'

const BASE_URL = 'https://www.nekopost.net'
const WWW_FILE_HOST = 'https://www.osemocphoto.com'
const FS_FILE_HOST = 'https://fs.osemocphoto.com'
const FILE_HOST_THRESHOLD = 17500
const CIPHER_PASSPHRASE = 'AeyTest'
const LATEST_PAGE_SIZE = 15
const SEARCH_PAGE_SIZE = 100

export const NekopostInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Nekopost',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Nekopost (Thai)',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    language: 'th',
    sourceTags: [{ text: 'Thai', type: BadgeColor.BLUE }],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

interface NekopostMetadata {
    page?: number
}

interface RawLatestChapter {
    pid: number
    projectName: string
    coverVersion?: number
}

interface RawSearchSummary {
    pid: number
    projectName: string
    projectType?: string
    coverVersion?: number
}

interface RawProjectInfo {
    projectInfo?: {
        Project: {
            projectId?: number
            pid?: number
            projectName: string
            aliasName?: string
            authorName?: string
            artistName?: string
            info?: string
            status: number
        }
        ListCate?: { CateName: string }[]
        ListChapter?: {
            ChapterID: number
            ChapterNo: string
            ChapterName: string
            PublishDate?: { String?: string }
            ProviderName?: string
        }[]
    }
}

interface RawChapterInfo {
    pageItem: { pageName: string; pageNo: number | string }[]
}

export class Nekopost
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
                checkCloudflareError(response, 'Nekopost')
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

    private fileHost(pid: number): string {
        return pid > FILE_HOST_THRESHOLD ? FS_FILE_HOST : WWW_FILE_HOST
    }

    private buildCoverUrl(pid: number, coverVersion?: number): string {
        const base = `${this.fileHost(pid)}/collectManga/${pid}/${pid}_cover.jpg`
        return coverVersion !== undefined ? `${base}?ver=${coverVersion}` : base
    }

    private mapStatus(status: number): string {
        switch (status) {
            case 1:
                return 'Ongoing'
            case 2:
                return 'Completed'
            case 3:
                return 'Licensed'
            default:
                return 'Unknown'
        }
    }

    private async postJson<T>(endpoint: string, payload: unknown): Promise<T> {
        const req = App.createRequest({
            url: `${BASE_URL}${endpoint}`,
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            data: JSON.stringify(payload),
        })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'Nekopost')
        return JSON.parse(res.data ?? '{}') as T
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popularSec = App.createHomeSection({
            id: 'popular',
            title: 'ยอดนิยม (Popular)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: false,
        })
        const latestSec = App.createHomeSection({
            id: 'latest',
            title: 'อัปเดตล่าสุด (Latest)',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true,
        })
        sectionCallback(popularSec)
        sectionCallback(latestSec)

        const [popRes, latRes] = await Promise.all([
            this.postJson<{ listProject?: RawSearchSummary[] }>('/api/project/list/popular', {
                type: 'mc',
                paging: { pageNo: 1, pageSize: 15 },
            }),
            this.postJson<{ listChapter?: RawLatestChapter[] }>('/api/project/latest', {
                type: 'm',
                paging: { pageNo: 1, pageSize: LATEST_PAGE_SIZE },
            }),
        ])

        popularSec.items = (popRes.listProject ?? []).map((p) =>
            App.createPartialSourceManga({
                mangaId: String(p.pid),
                title: p.projectName,
                image: this.buildCoverUrl(p.pid, p.coverVersion),
            })
        )
        sectionCallback(popularSec)

        const latestItems: PartialSourceManga[] = (latRes.listChapter ?? []).map((c) =>
            App.createPartialSourceManga({
                mangaId: String(c.pid),
                title: c.projectName,
                image: this.buildCoverUrl(c.pid, c.coverVersion),
            })
        )
        latestSec.items = latestItems
        latestSec.containsMoreItems = latestItems.length === LATEST_PAGE_SIZE
        sectionCallback(latestSec)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: NekopostMetadata | undefined): Promise<PagedResults> {
        if (homepageSectionId !== 'latest') {
            return App.createPagedResults({ results: [] })
        }
        const page = metadata?.page ?? 1
        const res = await this.postJson<{ listChapter?: RawLatestChapter[] }>('/api/project/latest', {
            type: 'm',
            paging: { pageNo: page, pageSize: LATEST_PAGE_SIZE },
        })
        const results = (res.listChapter ?? []).map((c) =>
            App.createPartialSourceManga({
                mangaId: String(c.pid),
                title: c.projectName,
                image: this.buildCoverUrl(c.pid, c.coverVersion),
            })
        )
        return App.createPagedResults({
            results,
            metadata: results.length === LATEST_PAGE_SIZE ? { page: page + 1 } : undefined,
        })
    }

    async getSearchResults(query: SearchRequest, metadata: NekopostMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const res = await this.postJson<{ listProject?: RawSearchSummary[] }>('/api/project/search', {
            keyword: (query.title ?? '').trim(),
            status: 0,
            paging: { pageNo: page, pageSize: SEARCH_PAGE_SIZE },
        })

        const rawList = res.listProject ?? []
        const results = rawList
            .filter((p) => p.projectType === 'm')
            .map((p) =>
                App.createPartialSourceManga({
                    mangaId: String(p.pid),
                    title: p.projectName,
                    image: this.buildCoverUrl(p.pid, p.coverVersion),
                })
            )

        return App.createPagedResults({
            results,
            metadata: rawList.length === SEARCH_PAGE_SIZE ? { page: page + 1 } : undefined,
        })
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const data = await this.postJson<RawProjectInfo>('/api/project/detail2', { pid: Number(mangaId) })
        const info = data.projectInfo
        if (!info) {
            throw new Error(`Project ${mangaId} not found`)
        }
        const p = info.Project
        const pid = p.projectId ?? p.pid ?? Number(mangaId)
        const titles = [p.projectName]
        if (p.aliasName && p.aliasName.trim() && p.aliasName !== p.projectName) {
            titles.push(p.aliasName.trim())
        }
        const tags: Tag[] = (info.ListCate ?? []).map((c) =>
            App.createTag({ id: c.CateName.toLowerCase(), label: c.CateName })
        )

        return App.createSourceManga({
            id: String(pid),
            mangaInfo: App.createMangaInfo({
                titles,
                image: this.buildCoverUrl(pid),
                author: p.authorName ?? '',
                artist: p.artistName ?? p.authorName ?? '',
                desc: p.info ?? '',
                status: this.mapStatus(p.status),
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const data = await this.postJson<RawProjectInfo>('/api/project/detail2', { pid: Number(mangaId) })
        const info = data.projectInfo
        if (!info) return []
        if (info.Project.status === 3) {
            throw new Error('Licensed')
        }
        const pid = info.Project.projectId ?? info.Project.pid ?? Number(mangaId)
        const chapters = info.ListChapter ?? []
        const total = chapters.length

        return chapters.map((ch, idx) => {
            const num = parseFloat(ch.ChapterNo)
            return App.createChapter({
                id: `${pid}/${ch.ChapterID}`,
                name: ch.ChapterName || `ตอนที่ ${ch.ChapterNo}`,
                chapNum: Number.isFinite(num) ? num : total - idx,
                group: ch.ProviderName ?? '',
                langCode: '🇹🇭',
                time: parseThaiDate(ch.PublishDate?.String),
                sortingIndex: total - idx,
            })
        })
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const parts = chapterId.split('/')
        const pid = Number(parts[0] ?? mangaId)
        const cid = Number(parts[1] ?? 0)

        const req = App.createRequest({
            url: `${BASE_URL}/api/handler/cinfo`,
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            data: JSON.stringify({ p: pid, c: cid }),
        })
        const res = await this.requestManager.schedule(req, 1)
        checkCloudflareError(res, 'Nekopost')

        const encrypted = (res.data ?? '').trim()
        const decrypted = CryptoJS.AES.decrypt(encrypted, CIPHER_PASSPHRASE).toString(CryptoJS.enc.Utf8)
        if (!decrypted) {
            throw new Error('Failed to decrypt Nekopost chapter info')
        }
        const info = JSON.parse(decrypted) as RawChapterInfo
        const pages = (info.pageItem ?? [])
            .slice()
            .sort((a, b) => Number(a.pageNo) - Number(b.pageNo))
            .map((p) => p.pageName)
            .filter((u) => Boolean(u))

        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages,
        })
    }
}
