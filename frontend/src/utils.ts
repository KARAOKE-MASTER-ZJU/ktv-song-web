import { sha256 } from "js-sha256";
import type { Ref } from 'vue';
import type { RoomSettings } from './types';
import type { Song, SongDraft, SongLists } from './types/song';

const BILIBILI_SHORT_HOSTS = new Set(['b23.tv', 'bili22.cn', 'bili23.cn', 'bili33.cn', 'bili2233.cn']);

const isBilibiliWebUrl = (url: URL) =>
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    (url.hostname === 'bilibili.com' || url.hostname.endsWith('.bilibili.com') || BILIBILI_SHORT_HOSTS.has(url.hostname));

const isBilibiliWebLink = (link: string) => {
    try {
        return isBilibiliWebUrl(new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`));
    } catch {
        return false;
    }
};

export const createUUId = () => {
    // randomUUID依赖安全上下文
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export function initUtils(lastHash: Readonly<Ref<string>>) {

    const normalizeBilibiliTitle = (rawTitle?: string | null) => {
        let title = (rawTitle || "").trim();
        if (!title) return '';

        // 先剥掉 B 站分享文案完整包裹标题的最外层【】，保留内部标签。
        if (title.startsWith('【')) {
            let depth = 0;
            for (let i = 0; i < title.length; i++) {
                if (title[i] === '【') depth++;
                if (title[i] === '】') depth--;
                if (depth === 0) {
                    if (i === title.length - 1) title = title.slice(1, -1).trim();
                    break;
                }
            }
        }

        // 只删除末尾的 B 站分享后缀，兼容连字符两侧的空白。
        title = title.replace(/\s*-\s*哔哩哔哩(?:番剧)?\s*$/i, '').trim();

        const blacklist = /(ニコカラ|on[ /]?vocal|off[ /]?vocal|on\/off vocal|假名|字幕|罗马音|和声伴奏|纯k投屏|自用|完整版MV|KTV字幕|KTV|Karaoke|搬运|カラオケ|nicokara|卡拉OK|歌词|分唱)/gi;

        function cleanTitleNested(inputTitle: string) {
            const brackets: Partial<Record<string, string>> = { '】': '【', ']': '[', ')': '(', '）': '（', '』': '『', '」': '「' };
            const leftBrackets = Object.values(brackets);

            let chars = (inputTitle || '').split('');
            let stack: { type: string; index: number }[] = [];
            for (let i = 0; i < chars.length; i++) {
                let char = chars[i];

                if (leftBrackets.includes(char)) {
                    stack.push({ type: char, index: i });
                } else if (brackets[char]) {
                    let lastMatchIdx = -1;
                    for (let j = stack.length - 1; j >= 0; j--) {
                        if (stack[j].type === brackets[char]) {
                            lastMatchIdx = j;
                            break;
                        }
                    }

                    if (lastMatchIdx !== -1) {
                        let left = stack.splice(lastMatchIdx, 1)[0];
                        let start = left.index;
                        let end = i;

                        let currentContent = chars.slice(start, end + 1).join('');

                        blacklist.lastIndex = 0;
                        if (blacklist.test(currentContent)) {
                            for (let k = start; k <= end; k++) {
                                chars[k] = "";
                            }
                        }
                    }
                }
            }

            let result = chars.join('');

            const emptyBrackets = /(\(\s*\)|\[\s*]|【\s*】|（\s*）|『\s*』|「\s*」)/g;
            while (emptyBrackets.test(result)) {
                result = result.replace(emptyBrackets, '');
            }

            return result.replace(/\s+/g, ' ').trim();
        }

        title = cleanTitleNested(title);
        title = title.replace(blacklist, "");
        return title.replace(/\s+/g, ' ').trim();
    };

    async function getHash(songLists?: Partial<SongLists> | null) {
        // Only support the new SongLists shape: { queued: [], singing: null, sung: [] }
        if (!songLists || typeof songLists !== 'object') return "EMPTY_LIST_HASH";

        const queued = songLists.queued || [];
        const singing = songLists.singing || null;
        const sung = songLists.sung || [];

        const isEmpty = queued.length === 0 && !singing && sung.length === 0;
        if (isEmpty) return "EMPTY_LIST_HASH";

        const songToStr = (s: Song) => `<${encodeURIComponent(s.id)}&${encodeURIComponent(s.title)}&${encodeURIComponent(s.url)}&${encodeURIComponent(s.addedBy || '')}>`;
        const queuedStr = queued.map(songToStr).join(',');
        const singingStr = singing ? songToStr(singing) : 'null';
        const sungStr = sung.map(songToStr).join(',');
        const str = ['q:', queuedStr, 'i:', singingStr, 's:', sungStr].join(';');

        // compute sha256 hex same as backend
        if (window.isSecureContext && window.crypto && window.crypto.subtle) {
            try {
                const msgBuffer = new TextEncoder().encode(str);
                const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
                return Array.from(new Uint8Array(hashBuffer))
                    .map(b => b.toString(16).padStart(2, '0'))
                    .join('');
            } catch (e) {
                console.warn("Native Crypto API failed, falling back to js-sha256...", e);
            }
        }
        if (typeof sha256 === 'function') {
            return sha256(str);
        }

        console.error("SHA-256 calculation failed: No supported method available.");
        return "EMPTY_LIST_HASH";
    }

    const parseBilibiliShortLink = async (link?: string | null) => {
        if (!link) return;
        if (link.startsWith('bilibili://') || isBilibiliWebLink(link) || link.match(/BV[a-zA-Z0-9]{10}/i)) {
            try {
                const res: { success: true; link: string } | { success: false } = await fetch(`api/parseLink`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                        link
                    })
                }).then(r => r.json());
                if (res.success) {
                    return res.link;
                }
            } catch (e) {
                console.error("Next Song Error:", e);
            }
        }
        return link;
    }

    const handleAutoRecognize = (text: string | null | undefined, form: SongDraft) => {
        let raw = (text || "").trim();
        if (!raw) return;

        // 提取链接
        const urlMatch = raw.match(/https?:\/\/(?:(?:[a-zA-Z0-9-]+\.)?bilibili\.com|b23\.tv|bili(?:22|23|33|2233)\.cn)\/[^\s<>"'【】]+|bilibili:\/\/[^\s<>"'【】]+/i);

        if (urlMatch) form.url = urlMatch[0];

        // 去掉链接并 trim 后，按外层括号、末尾分享后缀、内部标签的顺序清理标题。
        const titleWithoutLink = urlMatch ? raw.replace(urlMatch[0], '').trim() : raw;
        form.title = normalizeBilibiliTitle(titleWithoutLink);
    };

    const executeJump = (url: string, jumpMode: RoomSettings['jumpMode']) => {
        // 番剧单集和整季分别使用 ep_id、season_id，不套用普通视频的分 P 参数。
        try {
            const parsedUrl = new URL(url);
            let bangumiId: string | null = null;
            let bangumiType: string | null = null;
            if (parsedUrl.protocol === 'bilibili:') {
                const epMatch = parsedUrl.hostname === 'pgc' && parsedUrl.pathname.match(/^\/season\/ep\/([1-9]\d*)\/?$/);
                const ssMatch = parsedUrl.hostname === 'bangumi' && parsedUrl.pathname.match(/^\/season\/([1-9]\d*)\/?$/);
                const bangumiMatch = epMatch || ssMatch;
                if (bangumiMatch) {
                    bangumiId = bangumiMatch[1];
                    bangumiType = epMatch ? 'ep' : 'ss';
                }
            } else if (isBilibiliWebUrl(parsedUrl)) {
                const match = parsedUrl.pathname.match(/^\/(?:bangumi\/play\/)?(ep|ss)([1-9]\d*)\/?$/);
                if (match) {
                    bangumiType = match[1];
                    bangumiId = match[2];
                }
            }
            if (bangumiId) {
                if (jumpMode === 'app') {
                    window.location.href = bangumiType === 'ep'
                        ? `bilibili://pgc/season/ep/${bangumiId}`
                        : `bilibili://bangumi/season/${bangumiId}`;
                } else {
                    window.open(`https://m.bilibili.com/bangumi/play/${bangumiType}${bangumiId}`, '_blank');
                }
                return;
            }
        } catch {
            // 继续使用原有的视频或通用链接跳转。
        }
        // 尝试从已有的 URL 中提取分P参数和 BV 号
        // url 可能是前端生成或后端解析出来的 bilibili://video/BVxxx?page=0 或 bilibili://video/BVxxx?page=1
        let bvId: string | null = null;
        let pageIdx: string | null = null;

        const bvMatch = url.match(/BV[a-zA-Z0-9]{10}/i);
        if (bvMatch) {
            bvId = bvMatch[0];
            const urlObj = new URL(url.replace('bilibili://', 'https://')); // 借用 URL 对象解析参数
            pageIdx = urlObj.searchParams.get('page');
            const webPageParam = pageIdx === null ? urlObj.searchParams.get('p') : null;
            if (webPageParam !== null) {
                const webPage = parseInt(webPageParam, 10);
                if (Number.isFinite(webPage)) pageIdx = String(Math.max(0, webPage - 1));
            }
        }

        if (jumpMode === 'app') {
            // --- App ---
            if (bvId) {
                const pageForApp = pageIdx ? parseInt(pageIdx) : null;
                const appUrl = `bilibili://video/${bvId}${pageForApp !== null ? `?page=${pageForApp}` : ''}`;
                window.location.href = appUrl;
            } else {
                window.location.href = url;
            }
        } else {
            // --- Web ---
            if (bvId) {
                // H5 端的分 P 参数通常是 p=(page+1)，参数p为从1开始编号的变量
                // 这里的处理是为了让 Web 端也能跳到对应的分 P
                const pageForWeb = pageIdx ? parseInt(pageIdx) : null;
                const pForWeb = pageForWeb !== null ? pageForWeb + 1 : null;
                // 这里的unique_k=0不知道是什么，反正加上之后b站手机网页会显示更详细的信息
                const webUrl = `https://m.bilibili.com/video/${bvId}?unique_k=0${pForWeb ? `&p=${pForWeb}` : ''}`;
                window.open(webUrl, '_blank');
            } else {
                window.open(url, '_blank');
            }
        }
    }

    const backHome = () => {
        window.location.href = './';
    }

    // 获取最长递增子序列的索引下标
    function getLISIndices(arr: number[]) {
        const p = arr.slice();
        const result = [0];
        let i: number, j: number, u: number, v: number, c: number;
        const len = arr.length;
        for (i = 0; i < len; i++) {
            const arrI = arr[i];
            if (arrI !== -1) {
                j = result[result.length - 1];
                if (arr[j] < arrI) {
                    p[i] = j;
                    result.push(i);
                    continue;
                }
                u = 0;
                v = result.length - 1;
                while (u < v) {
                    c = (u + v) >> 1;
                    if (arr[result[c]] < arrI) u = c + 1;
                    else v = c;
                }
                if (arrI < arr[result[u]]) {
                    if (u > 0) p[i] = result[u - 1];
                    result[u] = i;
                }
            }
        }
        u = result.length;
        v = result[u - 1];
        while (u-- > 0) {
            result[u] = v;
            v = p[v];
        }
        return result;
    }

    return {
        getHash,
        parseBilibiliShortLink,
        handleAutoRecognize,
        executeJump,
        backHome,
        getLISIndices,
        normalizeBilibiliTitle
    };
}
