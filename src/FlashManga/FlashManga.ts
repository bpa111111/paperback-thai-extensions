import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { MangaThemesia } from '../MangaThemesia'

const DOMAIN = 'https://www.flash-manga.net'

export const FlashMangaInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Flash-Manga',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Flash-Manga (Thai)',
    contentRating: ContentRating.EVERYONE,
    websiteBaseURL: DOMAIN,
    language: 'th',
    sourceTags: [
        { text: 'Thai', type: BadgeColor.BLUE },
    ],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

export class FlashManga extends MangaThemesia {
    override baseUrl = DOMAIN
    override sourceName = 'Flash-Manga'
    override reverseChapters = true
}
