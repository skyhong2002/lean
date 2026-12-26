// Adapted from tag.observe.tw InstallApp (MIT, Sky Hong).
import { Download } from 'lucide-react'

import { useEffect, useRef, useState } from 'react'

// 安裝 Web App: uses the browser's install prompt where there is one (Chrome,
// Edge, Android), otherwise
// shows the steps for the visitor's browser (Safari has no prompt API).

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
declare global {
  interface Window {
    __installPrompt?: InstallPrompt | null
  }
}

type Platform = 'ios' | 'mac-safari' | 'android' | 'firefox' | 'desktop'
function detect(): Platform {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (ios) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Firefox\//.test(ua)) return 'firefox'
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return 'mac-safari'
  return 'desktop'
}

const STEPS: Record<Platform, { title: string; steps: string[] }> = {
  ios: {
    title: 'iPhone／iPad',
    steps: ['用 Safari 開啟 lean.comeout.tw', '點畫面下方（iPad 在右上）的「分享」按鈕', '選「加入主畫面」，再點「新增」'],
  },
  'mac-safari': { title: 'Mac 上的 Safari', steps: ['點選單列的「檔案」', '選「加入 Dock」，再點「加入」'] },
  android: {
    title: 'Android',
    steps: ['點瀏覽器右上角的「⋮」選單', '選「安裝應用程式」或「加到主畫面」', '依提示完成'],
  },
  firefox: {
    title: 'Firefox',
    steps: ['電腦版 Firefox 不支援安裝 Web App', '請改用 Chrome、Edge 或 Safari 開啟本站，再點一次「安裝 Web App」'],
  },
  desktop: {
    title: 'Chrome／Edge',
    steps: ['點網址列右側的「安裝」圖示', '或從瀏覽器選單選「投放、儲存與分享」→「安裝網頁…」（Edge：「應用程式」→「安裝此網站」）'],
  },
}

export function InstallApp() {
  const [installed, setInstalled] = useState(false)
  const [platform, setPlatform] = useState<Platform>('desktop')
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    setPlatform(detect())
    const standalone =
      matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setInstalled(standalone)
    const keep = (e: Event) => {
      e.preventDefault()
      window.__installPrompt = e as InstallPrompt
    }
    const done = () => {
      window.__installPrompt = null
      setInstalled(true)
    }
    addEventListener('beforeinstallprompt', keep)
    addEventListener('appinstalled', done)
    return () => {
      removeEventListener('beforeinstallprompt', keep)
      removeEventListener('appinstalled', done)
    }
  }, [])

  async function install() {
    const prompt = window.__installPrompt
    if (prompt) {
      try { await prompt.prompt() } catch {
        window.__installPrompt = null
        dialog.current?.showModal()
        return
      }
      const { outcome } = await prompt.userChoice
      window.__installPrompt = null
      if (outcome === 'accepted') setInstalled(true)
      return
    }
    dialog.current?.showModal()
  }

  if (installed) return <span>已安裝 Web App</span>
  const help = STEPS[platform]
  return <>
    <button type="button" onClick={install}><Download size={15} />安裝 Web App</button>
    <dialog ref={dialog} aria-labelledby="install-app-title" className="install-help"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}>
      <div>
        <h2 id="install-app-title">在{help.title} 安裝 Lean</h2>
        <ol>{help.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <p>安裝後可從主畫面或應用程式清單開啟。使用網站需要連線。</p>
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>知道了</button>
      </div>
    </dialog>
  </>
}
