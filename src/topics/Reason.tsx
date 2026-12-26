import { useEffect, useId, useRef } from 'react'

export function Reason() {
  const hint = useId()
  const note = useRef<HTMLTextAreaElement>(null)
  function clear() {
    if (note.current) note.current.value = ''
  }

  useEffect(() => {
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])

  return <details>
    <summary>補充理由（選填，僅供自己查看）</summary>
    <p id={hint}>請勿填寫個資。筆記不會上傳、公開引用或計入票數，離開或重新整理此頁就會清除。</p>
    <label>選項沒說到的地方，你怎麼看？
      <textarea ref={note} aria-describedby={hint} rows={3} autoComplete="off" spellCheck={false}
        style={{ display: 'block', width: '100%', marginBlock: 8, padding: 8, resize: 'vertical' }} />
    </label>
    <button type="button" className="btn" onClick={clear}>清除筆記</button>
  </details>
}
