import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { MangaThemesia } from '../MangaThemesia'

const DOMAIN = 'https://www.xn--l3c0azab5a2gta.com'

export const SodsaimeInfo: SourceInfo = {
    version: '1.0.0',
    name: 'สดใสเมะ',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from สดใสเมะ (Thai)',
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

export class Sodsaime extends MangaThemesia {
    override baseUrl = DOMAIN
    override sourceName = 'สดใสเมะ'
}
