import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { Madara } from '../Madara'

const DOMAIN = 'https://doujinx-h.com'

export const DoujinxHInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Doujinx-H',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Doujinx-H (Thai)',
    contentRating: ContentRating.ADULT,
    websiteBaseURL: DOMAIN,
    language: 'th',
    sourceTags: [
        { text: 'Thai', type: BadgeColor.BLUE },
        { text: '18+', type: BadgeColor.RED },
    ],
    intents:
        SourceIntents.MANGA_CHAPTERS |
        SourceIntents.HOMEPAGE_SECTIONS |
        SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

export class DoujinxH extends Madara {
    override baseUrl = DOMAIN
    override sourceName = 'Doujinx-H'
    override mangaSubString = 'doujin'
    override genreDirectory = 'doujin-genre'
    override useNewChapterEndpoint = true
}
