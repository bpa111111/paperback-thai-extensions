import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { MangaThemesia } from '../MangaThemesia'

const DOMAIN = 'https://toomtam-manga.com'

export const ToomTamMangaInfo: SourceInfo = {
    version: '1.0.0',
    name: 'ToomTam-Manga',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from ToomTam-Manga (Thai)',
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

export class ToomTamManga extends MangaThemesia {
    override baseUrl = DOMAIN
    override sourceName = 'ToomTam-Manga'
    override seriesAuthorSelector = '.imptdt:contains(ผู้เขียน) i'
    override seriesArtistSelector = '.imptdt:contains(ศิลปิน) i'
    override seriesTypeSelector = '.imptdt:contains(พิมพ์) a'
}
