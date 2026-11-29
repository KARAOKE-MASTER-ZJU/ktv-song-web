export interface BilibiliVideoPart {
    page: number;
    part: string;
}

export interface BilibiliSearchVideo {
    bvid: string;
    title: string;
    pic: string;
    picProxy?: string;
    author?: string;
    tags: string[];
    rawTags?: string[];
    instrumentalWarning?: boolean;
    parts: BilibiliVideoPart[];
}

export interface BilibiliPartSelection {
    item: BilibiliSearchVideo;
    part: BilibiliVideoPart;
}

export type BilibiliSearchResponse =
    | { success: true; keyword: string; items: BilibiliSearchVideo[] }
    | { success: false; msg?: string };
