import { sha256 } from 'js-sha256';
import type { Song, SongLists } from '../../types/song';

export const EMPTY_LIST_HASH = 'EMPTY_LIST_HASH';

export async function getSongListHash(songLists?: Partial<SongLists> | null) {
    // Only support the new SongLists shape: { queued: [], singing: null, sung: [] }
    if (!songLists || typeof songLists !== 'object') return EMPTY_LIST_HASH;

    const queued = songLists.queued || [];
    const singing = songLists.singing || null;
    const sung = songLists.sung || [];

    const isEmpty = queued.length === 0 && !singing && sung.length === 0;
    if (isEmpty) return EMPTY_LIST_HASH;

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
    return EMPTY_LIST_HASH;
}
