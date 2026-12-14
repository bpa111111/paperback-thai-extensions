import {
    Chapter,
    ChapterDetails,
    ChapterProviding,
    CloudflareBypassRequestProviding,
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
    SourceManga,
    Tag,
    TagSection,
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { Cheerio, CheerioAPI } from 'cheerio'
import {
    base64ToBytes,
    bytesToUtf8,
    checkCloudflareError,
    decodeHtmlEntities,
    imgSrc,
    normalizeStatus,
    parseThaiDate,
    resolveUrl,
    stripDomain,
} from './SharedUtils'

interface MangaThemesiaMetadata {
    page?: number
}

export abstract class MangaThemesia
implements
        ChapterProviding,
        HomePageSectionsProviding,
        MangaProviding,
        SearchResultsProviding,
        CloudflareBypassRequestProviding {
    abstract baseUrl: string
    abstract sourceName: string

    mangaUrlDirectory = '/manga'
    reverseChapters = false
    stripReferer = false

    seriesAuthorSelector =
        '.infotable tr:contains(Author) td:last-child, .infotable tr:contains(ผู้แต่ง) td:last-child, .tsinfo .imptdt:contains(Author) i, .tsinfo .imptdt:contains(ผู้แต่ง) i, .tsinfo .imptdt:contains(นักเขียน) i, .fmed b:contains(Author)+span, .fmed b:contains(ผู้แต่ง)+span'
    seriesArtistSelector =
        '.infotable tr:contains(Artist) td:last-child, .infotable tr:contains(นักวาด) td:last-child, .tsinfo .imptdt:contains(Artist) i, .tsinfo .imptdt:contains(นักวาด) i, .tsinfo .imptdt:contains(ศิลปิน) i, .fmed b:contains(Artist)+span'
    seriesTypeSelector =
        '.infotable tr:contains(Type) td:last-child, .infotable tr:contains(ประเภท) td:last-child, .tsinfo .imptdt:contains(Type) i, .tsinfo .imptdt:contains(Type) a, .tsinfo .imptdt:contains(ประเภท) a, .fmed b:contains(Type)+span, a[href*="type="]'
    seriesStatusSelector =
        '.infotable tr:contains(Status) td:last-child, .infotable tr:contains(สถานะ) td:last-child, .tsinfo .imptdt:contains(Status) i, .tsinfo .imptdt:contains(สถานะ) i, .fmed b:contains(Status)+span, .fmed b:contains(สถานะ)+span'
    pageSelector = 'div#readerarea img'

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const headers: Record<string, string> = {
                    ...(request.headers ?? {}),
                    'user-agent': await this.requestManager.getDefaultUserAgent(),
                }
                if (this.stripReferer) {
                    delete headers['referer']
                    delete headers['Referer']
                } else {
                    headers['referer'] = `${this.baseUrl}/`
                }
                request.headers = headers
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => {
                checkCloudflareError(response, this.sourceName)
                return response
            },
        },
    })

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({
            url: `${this.baseUrl}/`,
            method: 'GET',
        })
    }

    getMangaShareUrl(mangaId: string): string {
        return resolveUrl(this.baseUrl, mangaId)
    }

    protected async fetchDocument(url: string): Promise<CheerioAPI> {
        const request = App.createRequest({ url, method: 'GET' })
        const response = await this.requestManager.schedule(request, 1)
        checkCloudflareError(response, this.sourceName)
        return cheerio.load(response.data ?? '')
    }

    protected dirPath(): string {
        return this.mangaUrlDirectory.replace(/^\/+|\/+$/g, '')
    }

    protected parseMangaList($: CheerioAPI): { items: PartialSourceManga[]; hasNext: boolean } {
        const items: PartialSourceManga[] = []
        const seen = new Set<string>()
        $('.utao .uta .imgu, .listupd .bs .bsx, .listo .bs .bsx').each((_, el) => {
            const $el = $(el)
            const $link = $el.find('a').first()
            const href = $link.attr('href')
            if (!href) return
            const mangaId = stripDomain(this.baseUrl, href)
            if (!mangaId || seen.has(mangaId)) return
            seen.add(mangaId)

            const rawTitle =
                $link.attr('title') ||
                $el.find('.tt').clone().children().remove().end().text() ||
                $el.find('.tt').text() ||
                $link.text()
            const title = decodeHtmlEntities(rawTitle.trim())
            if (!title) return

            const image = imgSrc($el.find('img').first(), this.baseUrl)
            const subtitle = $el.find('.epxs').first().text().trim() || undefined

            items.push(
                App.createPartialSourceManga({
                    mangaId,
                    image,
                    title,
                    subtitle,
                })
            )
        })

        const hasNext = $('div.pagination .next, div.hpage .r, a.next.page-numbers').length > 0
        return { items, hasNext }
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections: { id: string; title: string; order: string; type: HomeSectionType }[] = [
            { id: 'popular', title: 'ยอดนิยม (Popular)', order: 'popular', type: HomeSectionType.singleRowNormal },
            { id: 'latest', title: 'อัปเดตล่าสุด (Latest)', order: 'update', type: HomeSectionType.singleRowNormal },
            { id: 'new', title: 'เรื่องใหม่ (New Series)', order: 'latest', type: HomeSectionType.singleRowNormal },
        ]

        const emptySections = sections.map((s) =>
            App.createHomeSection({
                id: s.id,
                title: s.title,
                type: s.type,
                containsMoreItems: true,
            })
        )
        for (const sec of emptySections) {
            sectionCallback(sec)
        }

        const dir = this.dirPath()
        await Promise.all(
            sections.map(async (s, idx) => {
                const url = `${this.baseUrl}/${dir}/?order=${s.order}&page=1`
                const $ = await this.fetchDocument(url)
                const { items, hasNext } = this.parseMangaList($)
                const section = emptySections[idx]
                if (section) {
                    section.items = items
                    section.containsMoreItems = hasNext
                    sectionCallback(section)
                }
            })
        )
    }

    async getViewMoreItems(homepageSectionId: string, metadata: MangaThemesiaMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const orderMap: Record<string, string> = {
            popular: 'popular',
            latest: 'update',
            new: 'latest',
        }
        const order = orderMap[homepageSectionId] ?? 'update'
        const url = `${this.baseUrl}/${this.dirPath()}/?order=${order}&page=${page}`
        const $ = await this.fetchDocument(url)
        const { items, hasNext } = this.parseMangaList($)

        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        const url = `${this.baseUrl}/${this.dirPath()}/`
        const $ = await this.fetchDocument(url)
        const tags: Tag[] = []
        const seen = new Set<string>()

        $('ul.genx li, ul.genre li, input[name="genre[]"]').each((_, el) => {
            const $el = $(el)
            const $input = $el.is('input') ? $el : $el.find('input').first()
            const id = ($input.attr('value') ?? '').trim()
            const label = decodeHtmlEntities(
                ($el.find('label').first().text() || $el.text() || id).trim()
            )
            if (!id || !label || seen.has(id)) return
            seen.add(id)
            tags.push(App.createTag({ id, label }))
        })

        return tags.length > 0
            ? [App.createTagSection({ id: 'genres', label: 'หมวดหมู่ (Genres)', tags })]
            : []
    }

    async getSearchResults(query: SearchRequest, metadata: MangaThemesiaMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const params: string[] = [`page=${page}`]
        if (query.title && query.title.trim()) {
            params.push(`title=${encodeURIComponent(query.title.trim())}`)
        }
        for (const tag of query.includedTags ?? []) {
            params.push(`genre[]=${encodeURIComponent(tag.id)}`)
        }
        for (const tag of query.excludedTags ?? []) {
            params.push(`genre[]=${encodeURIComponent('-' + tag.id)}`)
        }
        const url = `${this.baseUrl}/${this.dirPath()}/?${params.join('&')}`
        const $ = await this.fetchDocument(url)
        const { items, hasNext } = this.parseMangaList($)

        return App.createPagedResults({
            results: items,
            metadata: hasNext ? { page: page + 1 } : undefined,
        })
    }

    parseMangaDetailsFromHtml($: CheerioAPI, mangaId: string): SourceManga {
        const $root = $('.bigcontent, .animefull, .main-info, .postbody').first()
        const $scope: Cheerio<any> = $root.length > 0 ? $root : $.root()

        const title = decodeHtmlEntities(
            ($scope.find('.entry-title, .ts-breadcrumb li:last-child span').first().text() || 'Unknown').trim()
        )
        const rawAuthor = $scope.find(this.seriesAuthorSelector).first().text().trim()
        const rawArtist = $scope.find(this.seriesArtistSelector).first().text().trim()
        const cleanPlaceholder = (v: string) =>
            !v || v === '-' || v.toLowerCase() === 'n/a' || v.toLowerCase() === 'unknown' ? '' : v

        const author = cleanPlaceholder(rawAuthor)
        const artist = cleanPlaceholder(rawArtist) || author

        const rawStatus = $scope.find(this.seriesStatusSelector).first().text().trim()
        const status = normalizeStatus(rawStatus)

        let desc = decodeHtmlEntities(
            $scope.find('.desc, .entry-content[itemprop="description"]').first().text().trim()
        )
        const altName = $scope
            .find('.alternative, .wd-full:contains(alt) span, .alter, .seriestualt')
            .first()
            .text()
            .trim()
        if (altName) {
            desc = desc ? `${desc}\n\nชื่ออื่น: ${altName}` : `ชื่ออื่น: ${altName}`
        }

        const tags: Tag[] = []
        const seenTag = new Set<string>()
        $scope.find('div.gnr a, .mgen a, .seriestugenre a').each((_, el) => {
            const label = decodeHtmlEntities($(el).text().trim())
            const href = $(el).attr('href') ?? ''
            const slug = href.replace(/\/+$/, '').split('/').pop() || label.toLowerCase().replace(/\s+/g, '-')
            if (label && !seenTag.has(slug)) {
                seenTag.add(slug)
                tags.push(App.createTag({ id: slug, label }))
            }
        })
        const seriesType = $scope.find(this.seriesTypeSelector).first().text().trim()
        if (seriesType && !seenTag.has(seriesType.toLowerCase())) {
            tags.push(App.createTag({ id: seriesType.toLowerCase(), label: seriesType }))
        }

        const image = imgSrc(
            $scope.find('.infomanga > div[itemprop="image"] img, .thumb img').first(),
            this.baseUrl
        )

        const titles = [title]
        if (altName) {
            for (const part of altName.split(/[,|/;]/)) {
                const t = part.trim()
                if (t && !titles.includes(t)) titles.push(t)
            }
        }

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles,
                image,
                author,
                artist,
                desc,
                status,
                tags: tags.length > 0 ? [App.createTagSection({ id: 'genres', label: 'Genres', tags })] : [],
            }),
        })
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const $ = await this.fetchDocument(resolveUrl(this.baseUrl, mangaId))
        return this.parseMangaDetailsFromHtml($, mangaId)
    }

    parseChaptersFromHtml($: CheerioAPI): Chapter[] {
        const list: Chapter[] = []
        const seen = new Set<string>()
        const rows = $('div.bxcl li, div.cl li, #chapterlist li, ul li:has(div.chbox):has(div.eph-num)').toArray()
        const total = rows.length

        rows.forEach((el, idx) => {
            const $el = $(el)
            const $link = $el.find('a').first()
            const href = $link.attr('href')
            if (!href) return
            const chapterId = stripDomain(this.baseUrl, href)
            if (!chapterId || seen.has(chapterId)) return
            seen.add(chapterId)

            const name = decodeHtmlEntities(
                ($el.find('.lch a, .chapternum').first().text() || $link.text() || `Chapter ${total - idx}`).trim()
            )
            const dateStr = $el.find('.chapterdate').first().text().trim()
            const time = parseThaiDate(dateStr)

            const numMatch = name.match(/(?:ตอนที่|chapter|ch\.?|ep\.?)\s*(\d+(?:\.\d+)?)/i) || name.match(/(\d+(?:\.\d+)?)/)
            const chapNum = numMatch?.[1] ? parseFloat(numMatch[1]) : total - idx

            list.push(
                App.createChapter({
                    id: chapterId,
                    name,
                    chapNum: Number.isFinite(chapNum) ? chapNum : total - idx,
                    langCode: '🇹🇭',
                    time,
                    sortingIndex: total - idx,
                })
            )
        })

        return this.reverseChapters ? list.reverse() : list
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const $ = await this.fetchDocument(resolveUrl(this.baseUrl, mangaId))
        return this.parseChaptersFromHtml($)
    }

    parsePagesFromHtml($: CheerioAPI): string[] {
        const pages: string[] = []
        $(this.pageSelector).each((_, el) => {
            const src = imgSrc($(el), this.baseUrl)
            if (src && !pages.includes(src)) {
                pages.push(src)
            }
        })
        if (pages.length > 0) return pages

        // Fallback: ts_reader.run(...) either in base64 data-URI script or inline script
        let scriptContent = ''
        const $b64 = $('script[src^="data:text/javascript;base64,dHNfcmVhZGVyLnJ1bih7"]').first()
        if ($b64.length > 0) {
            const rawSrc = $b64.attr('src') ?? ''
            const b64Part = rawSrc.split('base64,')[1] ?? ''
            if (b64Part) {
                scriptContent = bytesToUtf8(base64ToBytes(b64Part))
            }
        }
        if (!scriptContent) {
            $('script').each((_, el) => {
                const txt = $(el).html() ?? ''
                if (txt.includes('ts_reader.run')) {
                    scriptContent = txt
                    return false
                }
                return true
            })
        }

        if (scriptContent) {
            const match = scriptContent.match(/"images"\s*:\s*(\[[\s\S]*?\])/)
            if (match?.[1]) {
                try {
                    const arr = JSON.parse(match[1]) as unknown[]
                    for (const item of arr) {
                        if (typeof item === 'string' && item.trim()) {
                            pages.push(resolveUrl(this.baseUrl, item.trim()))
                        }
                    }
                } catch {
                    // Ignore parse error
                }
            }
        }

        return pages
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const $ = await this.fetchDocument(resolveUrl(this.baseUrl, chapterId))
        const pages = this.parsePagesFromHtml($)
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages,
        })
    }
}
