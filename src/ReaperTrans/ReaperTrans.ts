import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents,
} from '@paperback/types'
import { MangaThemesia } from '../MangaThemesia'

const DOMAIN = 'https://reapertrans.com'

export const ReaperTransInfo: SourceInfo = {
    version: '1.0.0',
    name: 'ReaperTrans',
    icon: 'icon.png',
    author: 'ibk',
    authorWebsite: 'https://github.com/keiyoushi/extensions-source',
    description: 'Extension that pulls manga from ReaperTrans (Thai)',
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

export class ReaperTrans extends MangaThemesia {
    override baseUrl = DOMAIN
    override sourceName = 'ReaperTrans'
}
