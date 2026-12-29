import { playData } from './server/load-play.ts'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { MEDIA } from './src/catalog.ts'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import react from '@vitejs/plugin-react'

// Only an explicit local build may read third-party images. Do not put
// private artwork in public/ or import it into the default module graph.
function localIcons() {
  const icons: Record<string, string> = {}
  for (const { id } of MEDIA) {
    const path = 'private/media-icons/' + id + '.png'
    if (!existsSync(path)) continue
    const data = readFileSync(path)
    if (data.length < 8 || data.length > 256 * 1024 || data.readUint32BE(0) !== 0x89504e47 || data.readUint32BE(4) !== 0x0d0a1a0a) {
      throw new Error('請確認媒體圖示為 256 KiB 以內的 PNG，檔案為 ' + path)
    }
    icons[id] = 'data:image/png;base64,' + data.toString('base64')
  }
  if (!Object.keys(icons).length) throw new Error('缺少本機媒體圖示，請使用 npm run build。')
  return icons
}

export default defineConfig(({ command, mode }) => {
  const withIcons = command === 'build' && mode === 'with-icons'
  const play = command === 'build' && mode === 'play'
  const productionPlay = mode === 'production-play'
  const account = mode === 'account'
  const marksDir = productionPlay && process.env.LEAN_MARKS_DIR
  const marks: Record<string, string> = {}
  if (marksDir) {
    for (const name of readdirSync(marksDir)) {
      if (!/^[a-z0-9_-]+\.png$/.test(name)) continue
      marks[name] = createHash('sha256').update(readFileSync(resolve(marksDir, name))).digest('hex').slice(0, 12)
    }
  }
  const reader = mode === 'live' || mode === 'lab'
  // Vite otherwise scans every HTML file, including archived single-file builds in private/.
  const entry = productionPlay || play ? 'src/play/main.tsx' : reader ? 'src/lab/main.tsx' : 'src/main.tsx'
  return {
    optimizeDeps: { entries: [entry] },
    publicDir: play ? false : 'public',
    define: {
      __LEAN_ICONS__: JSON.stringify(withIcons ? localIcons() : {}),
      __LEAN_WORDMARKS__: JSON.stringify(marks),
    },
    build: {
      outDir: productionPlay || account || reader || play ? 'private/' + mode : withIcons ? 'private/preview' : mode === 'research' ? 'private/research' : 'dist',
    },
    plugins: [
      productionPlay && {
        name: 'lean-production-play',
        transformIndexHtml: {
          order: 'pre',
          handler: html => html.replace('/src/main.tsx', '/' + entry)
            .replace(/<meta name="description".*?>/, '<meta name="description" content="滑動媒體字標，排出你眼中的政治報導光譜，也能從夯到拉評價媒體，和朋友交換圖卡。"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/pwa/icon-192.png">')
            .replace('<div id="root"></div>', '<div id="root"><p role="status" style="margin:3rem auto;text-align:center">正在讀取媒體名單…</p></div>'),
        },
      },
      play && {
        name: 'lean-local-play',
        transformIndexHtml: {
          order: 'pre',
          handler: html => html.replace('/src/main.tsx', '/' + entry)
            .replace(/<meta name="description".*?>/, '<meta name="robots" content="noindex,nofollow">')
            .replace('<div id="root">', () => '<script type="application/json" id="play-data">' +
              playData() + '</script><div id="root">'),
        },
      },
      reader && {
        name: 'lean-reader-lab',
        transformIndexHtml: {
          order: 'pre',
          handler: html => html.replace('/src/main.tsx', '/' + entry)
            .replace(/<meta name="description".*?>/, mode === 'lab'
              ? '<meta name="robots" content="noindex,nofollow">'
              : '<meta name="description" content="看看讀者怎麼看台灣媒體，邀朋友各自選擇，再對照彼此的觀察。"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/pwa/icon-192.png">'),
        },
      },
      react(),
      viteSingleFile({ useRecommendedBuildConfig: false }),
      {
        name: 'lean-offline-licenses',
        apply: 'build',
        transformIndexHtml() {
          // Keep notices in each standalone file, including the local preview.
          const notices = ['LICENSE', ...['react', 'react-dom', 'scheduler', 'lucide-react']
            .map(name => 'node_modules/' + name + '/LICENSE')]
            .map(path => path + '\n' + readFileSync(path, 'utf8')).join('\n')
          const rights = withIcons || play ? '\n本機試用版。媒體識別圖權利屬各權利人，不適用 Lean 的 MIT 授權。請勿散布此試用檔。' : ''
          return [
            { tag: 'template', injectTo: 'body', attrs: { id: 'licenses' }, children: (notices + rights).replaceAll('&', '&amp;').replaceAll('<', '&lt;') },
            ...(withIcons ? [{
              tag: 'p', injectTo: 'body-prepend' as const, attrs: { class: 'local-notice' },
              children: '本機試用版含媒體圖示，請勿轉傳此檔。個人圖卡可分享。',
            }] : []),
          ]
        },
      },
    ],
    server: {
      host: '127.0.0.1',
      watch: { ignored: [resolve(import.meta.dirname, 'private')] },
      strictPort: true,
      proxy: { '^/(api|auth|media)/': 'http://127.0.0.1:8787' },
      // The development checkout can contain unpublished research notes.
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx}', '**/.git/**', '**/docs/**', '**/assets/icon.svg', '**/private/**', '**/server/**', '**/data/**', '**/exports/**', '**/backups/**', '**/secrets/**'] },
    },
  }
})
