import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { Madara } from '../Madara'

const DOMAIN = 'https://doujin-lc.net'

export const DoujinLcInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Doujin-Lc',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Doujin-Lc (Thai)',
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

export class DoujinLc extends Madara {
    override baseUrl = DOMAIN
    override sourceName = 'Doujin-Lc'
    override mangaSubString = 'doujin'
    override pageListSelector = '.reading-content img'
}
