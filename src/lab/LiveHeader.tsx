import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Menu, Moon, Search, Sun, X } from 'lucide-react'
import { Wordmark } from '../art/Art'
import './live-header.css'

// Navigation grouping and mobile layout follow tag.observe.tw (MIT, Sky Hong).
const groups = [
  { label: '讀者', links: [['#readers', '讀者觀察', 1], ['#friends', '朋友對照', 0]] },
  { label: '看新聞', links: [['#news', '即時新聞', 5]] },
  { label: '看媒體', links: [['#map', '媒體地圖', 2], ['#sources', '來源對照', 3]] },
  { label: '關於', links: [['#guide', '說明', 4]] },
] as const

function ThemeSwitch() {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setDark(system.matches)
    system.addEventListener('change', sync)
    return () => system.removeEventListener('change', sync)
  }, [])
  const Icon = dark ? Sun : Moon
  return (
    <button type="button" onClick={() => setDark(!dark)} aria-label="切換淺色／深色模式" title="切換淺色／深色模式">
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </button>
  )
}

type Props = { tab: number; onSearch: (query: string) => void; onHome: () => void }

export function LiveHeader({ tab, onSearch, onHome }: Props) {
  const [pastMark, setPastMark] = useState(false)
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (tab !== 1) return
    function update() {
      const mark = document.getElementById('lean-masthead')
      setPastMark(mark ? mark.getBoundingClientRect().bottom <= (bar.current?.offsetHeight ?? 0) : window.scrollY > 0)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [tab])
  const [open, setOpen] = useState<'search' | 'menu' | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLDivElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const searching = open === 'search'
  const expanded = open === 'menu'
  useEffect(() => {
    if (!open) return
    const region = open === 'menu' ? menu : search
    const trigger = open === 'menu' ? menuButton : searchButton
    if (open === 'search') input.current?.focus()
    const outside = (event: Event) => {
      if (!region.current?.contains(event.target as Node)) setOpen(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(null)
        trigger.current?.focus()
      }
    }
    const desktop = matchMedia('(min-width: 1024px)')
    const close = () => setOpen(null)
    desktop.addEventListener('change', close)
    window.addEventListener('hashchange', close)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      desktop.removeEventListener('change', close)
      window.removeEventListener('hashchange', close)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  function navigate(index: number) {
    setOpen(null)
    if (index === 1) onHome()
    window.scrollTo(0, 0)
  }
  const MenuIcon = expanded ? X : Menu
  const SearchIcon = searching ? X : Search
  return (
    <header ref={bar} data-site-header className="live-header" data-at-top={tab === 1 && !pastMark || undefined}>
      <div className="live-bar">
        <a className="site-brand" href="#readers" aria-label="Lean 首頁" onClick={() => navigate(1)}>
          <Wordmark />
        </a>
        <div className="live-menu" ref={menu}>
          <button type="button" ref={menuButton} aria-controls="live-navigation" aria-expanded={expanded}
            aria-label={expanded ? '關閉導覽選單' : '開啟導覽選單'} onClick={() => setOpen(expanded ? null : 'menu')}>
            <MenuIcon size={22} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <nav id="live-navigation" aria-label="主要導覽">
            {groups.map(({ label, links }) => (
              <div key={label}>
                <span>{label}</span>
                <div>
                  {links.map(([href, title, index]) => (
                    <a key={href} href={href} aria-current={tab === index ? 'page' : undefined}
                      onClick={() => navigate(index)}>{title}</a>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>
        <div className="live-search" ref={search}>
          <button type="button" ref={searchButton} aria-controls="live-search-form" aria-expanded={searching}
            aria-label={searching ? '關閉媒體搜尋' : '開啟媒體搜尋'} onClick={() => setOpen(searching ? null : 'search')}>
            <SearchIcon size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <form id="live-search-form" role="search" aria-label="媒體來源" onSubmit={event => {
            event.preventDefault()
            onSearch(input.current?.value.trim() ?? '')
            setOpen(null)
            input.current?.blur()
            window.scrollTo(0, 0)
          }}>
            <input ref={input} type="search" aria-label="搜尋媒體來源" placeholder="搜尋媒體" maxLength={100} />
            <button type="submit" aria-label="搜尋"><Search size={18} strokeWidth={1.8} aria-hidden="true" /></button>
          </form>
        </div>
        <div className="live-actions">
          <ThemeSwitch />
          <a href="/previous/" target="_blank" rel="noopener noreferrer" title="舊版帳號與工具（另開分頁）">
            帳號<span className="sr-only">與舊版工具（另開分頁）</span>
          </a>
        </div>
      </div>
    </header>
  )
}
