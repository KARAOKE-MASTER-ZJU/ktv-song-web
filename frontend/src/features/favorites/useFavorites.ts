import { computed, ref, watch } from 'vue';
import type { FavoriteSong, SongDraft } from '../../types/song';

export function useFavorites(parseLink: (url: string) => Promise<string | undefined>) {
    const favorites = ref<FavoriteSong[]>(JSON.parse(localStorage.getItem('ktv_favorites') || '[]'));
    const searchQuery = ref('');

    const filteredFavorites = computed(() => {
        if (!searchQuery.value.trim()) {
            return favorites.value;
        }
        const query = searchQuery.value.toLowerCase();
        return favorites.value.filter(fav => fav.title.toLowerCase().includes(query) || fav.url.toLowerCase().includes(query));
    });
    watch(favorites, (val) => localStorage.setItem('ktv_favorites', JSON.stringify(val)), { deep: true });

    const isFavorited = (song: Pick<SongDraft, 'url'>) => {
        return favorites.value.some(f => f.url === song.url);
    };

    const toggleFavorite = (song: SongDraft) => {
        const index = favorites.value.findIndex(f => f.url === song.url);
        if (index > -1) {
            favorites.value.splice(index, 1);
        } else {
            favorites.value.push({
                id: 'fav-' + Math.random().toString(36).slice(2, 11), title: song.title, url: song.url
            });
        }
    };

    const addFromDraft = async ({ title, url }: SongDraft) => {
        const id = Date.now();
        const parsedUrl = await parseLink(url);
        if (parsedUrl === undefined) throw new Error('未返回歌曲链接');
        if (isFavorited({ url: parsedUrl })) return false;
        favorites.value.push({ id, title, url: parsedUrl });
        return true;
    };

    const exportFavorites = () => {
        const dataStr = JSON.stringify(favorites.value, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ktv_favorites_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const importFavorites = (event: Event) => {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const imported: SongDraft[] = JSON.parse(reader.result as string);
                if (Array.isArray(imported)) {
                    const currentUrls = new Set(favorites.value.map(f => f.url));
                    const newItems = imported.filter(item => item.title && item.url && !currentUrls.has(item.url)).map(item => ({
                        id: 'fav-' + Math.random().toString(36).slice(2, 11), title: item.title, url: item.url
                    }));

                    if (newItems.length > 0) {
                        favorites.value = [...favorites.value, ...newItems];
                        alert(`成功导入 ${newItems.length} 首歌曲`);
                    } else {
                        alert('没有发现新的歌曲或文件格式不正确');
                    }
                } else {
                    alert('无效的 JSON 格式：应为数组');
                }
            } catch (err) {
                console.error(err);
                alert('解析 JSON 失败');
            }
            input.value = '';
        };
        reader.readAsText(file);
    };

    return {
        favorites,
        searchQuery,
        filteredFavorites,
        isFavorited,
        toggleFavorite,
        addFromDraft,
        exportFavorites,
        importFavorites,
    };
}
