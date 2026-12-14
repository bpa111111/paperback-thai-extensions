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
import { CheerioAPI } from 'cheerio'
import {
    checkCloudflareError,
    decodeHtmlEntities,
    imgSrc,
    normalizeStatus,
    parseThaiDate,
    resolveUrl,
    stripDomain,
} from './SharedUtils'

interface MadaraMetadata {
    page?: number
}

export abstract class Madara
implements
        ChapterProviding,
        HomePageSectionsProviding,
        MangaProviding,
        SearchResultsProviding,
        CloudflareBypassRequestProviding {
    abstract baseUrl: string
    abstract sourceName: string

    mangaSubString = 'manga'
    genreDirectory = 'manga-genre'
    useNewChapterEndpoint = false
    pageListSelector = 'div.page-break img, li.blocks-gallery-item img, .reading-content img'

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                request.headers = {
                    ...(request.headers ?? {}),
                    'user-agent': await this.requestManager.getDefaultUserAgent(),
                    referer: `${this.baseUrl}/`,
                }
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

    protected parseArchiveList($: CheerioAPI): { items: PartialSourceManga[]; hasNext: boolean } {
        const items: PartialSourceManga[] = []
        const seen = new Set<string>()
        const $cards = $('div.page-item-detail, div.c-tabs-item__content')

        $cards.each((_, el) => {
            const $el = $(el)
            const $link = $el.find('div.post-title a, .item-summary a').first()
            const href = $link.attr('href')
            if (!href) return
            const mangaId = stripDomain(this.baseUrl, href)
            if (!mangaId || seen.has(mangaId)) return
            seen.add(mangaId)

            const title = decodeHtmlEntities($link.text().trim())
            if (!title) return

            const image = imgSrc($el.find('img').first(), this.baseUrl)
            const subtitle = $el.find('.latest-chap .chapter a').first().text().trim() || undefined

            items.push(
                App.createPartialSourceManga({
                    mangaId,
                    image,
                    title,
                    subtitle,
                })
            )
        })

        const hasNext =
            $('div.nav-previous a, a.nextpostslink, a.next.page-numbers').length > 0 ||
            items.length >= 12
        return { items, hasNext }
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections: { id: string; title: string; order: string; type: HomeSectionType }[] = [
            { id: 'popular', title: 'ยอดนิยม (Popular)', order: 'views', type: HomeSectionType.singleRowNormal },
            { id: 'latest', title: 'อัปเดตล่าสุด (Latest)', order: 'latest', type: HomeSectionType.singleRowNormal },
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

        await Promise.all(
            sections.map(async (s, idx) => {
                const url = `${this.baseUrl}/${this.mangaSubString}/page/1/?m_orderby=${s.order}`
                const $ = await this.fetchDocument(url)
                const { items, hasNext } = this.parseArchiveList($)
                const section = emptySections[idx]
                if (section) {
                    section.items = items
                    section.containsMoreItems = hasNext
                    sectionCallback(section)
                }
            })
        )
    }

    async getViewMoreItems(homepageSectionId: string, metadata: MadaraMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const order = homepageSectionId === 'popular' ? 'views' : 'latest'
        const url = `${this.baseUrl}/${this.mangaSubString}/page/${page}/?m_orderby=${order}`
        const $ = await this.fetchDocument(url)
        const { items, hasNext } = this.parseArchiveList($)
        return App.createPagedResults({
            results: items,
            metadata: hasNext && items.length > 0 ? { page: page + 1 } : undefined,
        })
    }

    async getSearchTags(): Promise<TagSection[]> {
        const url = `${this.baseUrl}/${this.mangaSubString}/`
        const $ = await this.fetchDocument(url)
        const tags: Tag[] = []
        const seen = new Set<string>()

        $(`a[href*="/${this.genreDirectory}/"]`).each((_, el) => {
            const $el = $(el)
            const href = $el.attr('href') ?? ''
            const slug = href.replace(/\/+$/, '').split('/').pop() ?? ''
            const label = decodeHtmlEntities($el.text().trim())
            if (!slug || !label || seen.has(slug)) return
            seen.add(slug)
            tags.push(App.createTag({ id: slug, label }))
        })

        return tags.length > 0
            ? [App.createTagSection({ id: 'genres', label: 'หมวดหมู่ (Genres)', tags })]
            : []
    }

    async getSearchResults(query: SearchRequest, metadata: MadaraMetadata | undefined): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const q = (query.title ?? '').trim()
        const firstTag = query.includedTags?.[0]

        let url: string
        if (!q && firstTag) {
            url = `${this.baseUrl}/${this.genreDirectory}/${encodeURIComponent(firstTag.id)}/page/${page}/`
        } else {
            const genreParams = (query.includedTags ?? [])
                .map((t) => `genre[]=${encodeURIComponent(t.id)}`)
                .join('&')
            const baseSearch = `${this.baseUrl}/?s=${encodeURIComponent(q)}&post_type=wp-manga&paged=${page}`
            url = genreParams ? `${baseSearch}&${genreParams}` : baseSearch
        }

        const $ = await this.fetchDocument(url)
        const { items, hasNext } = this.parseArchiveList($)
        return App.createPagedResults({
            results: items,
            metadata: hasNext && items.length > 0 ? { page: page + 1 } : undefined,
        })
    }

    parseMangaDetailsFromHtml($: CheerioAPI, mangaId: string): SourceManga {
        const $h1 = $('div.post-title h1, div.post-title h3').first()
        const title = decodeHtmlEntities(
            ($h1.clone().children().remove().end().text() || $h1.text() || 'Unknown').trim()
        )
        const author = decodeHtmlEntities(
            $('div.author-content a').map((_, el) => $(el).text().trim()).get().join(', ')
        )
        const artist = decodeHtmlEntities(
            $('div.artist-content a').map((_, el) => $(el).text().trim()).get().join(', ')
        ) || author

        const statusRaw = $('div.post-status .post-content_item:contains(Status) .summary-content, div.post-status .post-content_item:contains(สถานะ) .summary-content')
            .last()
            .text()
            .trim()
        const status = normalizeStatus(statusRaw)

        const desc = decodeHtmlEntities(
            $('div.description-summary div.summary__content, div.summary_content div.manga-excerpt').first().text().trim()
        )

        const tags: Tag[] = []
        const seenTag = new Set<string>()
        $('div.genres-content a, div.tags-content a').each((_, el) => {
            const label = decodeHtmlEntities($(el).text().trim())
            const slug = ($(el).attr('href') ?? '').replace(/\/+$/, '').split('/').pop() || label.toLowerCase()
            if (label && !seenTag.has(slug)) {
                seenTag.add(slug)
                tags.push(App.createTag({ id: slug, label }))
            }
        })

        const image = imgSrc($('div.summary_image img').first(), this.baseUrl)

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [title],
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
        const rows = $('li.wp-manga-chapter').toArray()
        const total = rows.length

        rows.forEach((el, idx) => {
            const $el = $(el)
            const $link = $el.find('a').first()
            const href = ($link.attr('href') ?? '').trim()
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) return
            const chapterId = stripDomain(this.baseUrl, href)
            if (!chapterId || seen.has(chapterId)) return
            seen.add(chapterId)

            const name = decodeHtmlEntities($link.text().trim() || `Chapter ${total - idx}`)
            const dateStr =
                $el.find('img:not(.thumb)').attr('alt')?.trim() ||
                $el.find('span a').attr('title')?.trim() ||
                $el.find('span.chapter-release-date').text().trim()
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

        return list
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const mangaUrl = resolveUrl(this.baseUrl, mangaId)
        const $ = await this.fetchDocument(mangaUrl)
        const embedded = this.parseChaptersFromHtml($)
        if (embedded.length > 0 && !this.useNewChapterEndpoint) {
            return embedded
        }

        if (this.useNewChapterEndpoint) {
            const ajaxUrl = `${mangaUrl.replace(/\/+$/, '')}/ajax/chapters/`
            const req = App.createRequest({
                url: ajaxUrl,
                method: 'POST',
                headers: { 'x-requested-with': 'XMLHttpRequest' },
            })
            const res = await this.requestManager.schedule(req, 1)
            const $ajax = cheerio.load(res.data ?? '')
            const chapters = this.parseChaptersFromHtml($ajax)
            if (chapters.length > 0) return chapters
        }

        const postId =
            $('#manga-chapters-holder').attr('data-id') ||
            $('.rating-post-id').attr('value') ||
            $('link[rel="shortlink"]').attr('href')?.match(/[?&]p=(\d+)/)?.[1]

        if (postId) {
            const req = App.createRequest({
                url: `${this.baseUrl}/wp-admin/admin-ajax.php`,
                method: 'POST',
                headers: {
                    'content-type': 'application/x-www-form-urlencoded',
                    'x-requested-with': 'XMLHttpRequest',
                },
                data: `action=manga_get_chapters&manga=${encodeURIComponent(postId)}`,
            })
            const res = await this.requestManager.schedule(req, 1)
            const $ajax = cheerio.load(res.data ?? '')
            const chapters = this.parseChaptersFromHtml($ajax)
            if (chapters.length > 0) return chapters
        }

        return embedded
    }

    parsePagesFromHtml($: CheerioAPI): string[] {
        const pages: string[] = []
        $(this.pageListSelector).each((_, el) => {
            const src = imgSrc($(el), this.baseUrl)
            if (src && !pages.includes(src)) {
                pages.push(src)
            }
        })
        return pages
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        let url = resolveUrl(this.baseUrl, chapterId)
        if (!url.includes('style=list')) {
            url += (url.includes('?') ? '&' : '?') + 'style=list'
        }
        const $ = await this.fetchDocument(url)
        const pages = this.parsePagesFromHtml($)
        return App.createChapterDetails({
            id: chapterId,
            mangaId,
            pages,
        })
    }
}
