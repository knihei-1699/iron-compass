import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { version } from './package.json'
import {existsSync,readFileSync} from 'node:fs'

const pagesPath = process.env.PAGES_BASE_PATH
const base = pagesPath === undefined ? './' : '/' + pagesPath.split('/').filter(Boolean).map(part=>part + '/').join('')

const handoverFile='.private/abcj-handover.json'
const historyFile='.private/history.local.json'
export default defineConfig(({mode,command})=>({
  base,
  server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.private/**']}},
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __LOCAL_HANDOVER__: command==='serve' && mode==='development' && existsSync(handoverFile)
      ? JSON.stringify(JSON.parse(readFileSync(handoverFile,'utf8'))) : '[]',
  },
  plugins: [react(), {
    name:'local-history',
    apply:'serve',
    configureServer(server){
      server.middlewares.use('/__local-history',(req,res)=>{
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Cross-Origin-Resource-Policy','same-origin')
        if(mode!=='development' || req.method!=='GET' || req.headers['sec-fetch-site']!=='same-origin' ||
          !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') ||
          !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
          !existsSync(historyFile)){
          res.writeHead(204).end()
          return
        }
        res.setHeader('Content-Type','application/json')
        res.end(readFileSync(historyFile))
      })
    },
  }, VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    includeManifestIcons: false,
    manifest: {
      name: 'IRON COMPASS', short_name: 'IRON', lang: 'ja',
      start_url: './', scope: './', display: 'standalone',
      theme_color: '#101214', background_color: '#101214',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
      skipWaiting: false,
      clientsClaim: false,
    },
  })],
}))
