import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import HomePage from '@/pages/HomePage.vue'
import RoomPage from '@/pages/RoomPage.vue'

const routes = [
    { path: '/history', name: 'RoomHistory', component: () => import('@/pages/history/RoomHistoryPage.vue') },
    { path: '/history/transfer', name: 'RoomHistoryTransfer', component: () => import('@/pages/history/RoomHistoryTransferPage.vue') },
    { path: '/history/:uuid', name: 'RoomArchive', component: () => import('@/pages/history/RoomArchivePage.vue') },
    {
        path: '/',
        name: 'Home',
        component: HomePage
    },
    {
        path: '/room',
        name: 'Room',
        component: RoomPage
    }
] satisfies RouteRecordRaw[]

const router = createRouter({
    history: createWebHistory(),
    routes
})

router.beforeEach((to, from, next) => {
    const path = to.path;
    // 如果路径不是根目录 '/' 且以 '/' 结尾
    if (path !== '/' && path.endsWith('/')) {
        const nextPath = path.slice(0, -1);
        next({
            path: nextPath,
            query: to.query,
            hash: to.hash,
            replace: true
        });
    } else {
        next();
    }
})

export default router
