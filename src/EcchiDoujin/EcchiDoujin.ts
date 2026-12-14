import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { MangaThemesia } from '../MangaThemesia'

const DOMAIN = 'https://ecchi-doujin.com'

export const EcchiDoujinInfo: SourceInfo = {
    version: '1.0.0',
    name: 'Ecchi-Doujin',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from Ecchi-Doujin (Thai)',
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

export class EcchiDoujin extends MangaThemesia {
    override baseUrl = DOMAIN
    override sourceName = 'Ecchi-Doujin'
    override mangaUrlDirectory = '/doujin'
}
