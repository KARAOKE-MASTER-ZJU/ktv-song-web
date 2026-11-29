// frontend/src/vite.config.ts
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode, command }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const backendUrl = env.BACKEND_URL || 'http://localhost:5823';
    if (command === 'serve') console.log('env backend url:', backendUrl)
    return {
        plugins: [vue()],
        resolve: {
            alias: {
                '@': fileURLToPath(new URL('./src', import.meta.url)),
            },
        },
        server: {
            proxy: {
                '/api/': {
                    target: backendUrl,
                    changeOrigin: true,
                    ws: true,
                }
            }
        }
    }
})
