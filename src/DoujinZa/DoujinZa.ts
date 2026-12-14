import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { Madara } from '../Madara'

const DOMAIN = 'https://doujinza.com'

export const DoujinZaInfo: SourceInfo = {
    version: '1.0.0',
    name: 'DoujinZa',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from DoujinZa (Thai)',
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

export class DoujinZa extends Madara {
    override baseUrl = DOMAIN
    override sourceName = 'DoujinZa'
    override mangaSubString = 'doujin'
    override genreDirectory = 'doujin-genre'
}
