import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { Madara } from '../Madara'

const DOMAIN = 'https://manga-lc.net'

export const MangaLcInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Manga-Lc',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Manga-Lc (Thai)',
    contentRating: ContentRating.MATURE,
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

export class MangaLc extends Madara {
    override baseUrl = DOMAIN
    override sourceName = 'Manga-Lc'
    override pageListSelector = '.reading-content img'
}
