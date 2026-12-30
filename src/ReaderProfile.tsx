import type { ReactNode } from 'react'
import type { User } from './api'
import './reader.css'

export function ReaderProfile({ user, children }: { user: User; children: ReactNode }) {
  return (
    <div className="reader-profile">
      <span aria-hidden="true">{Array.from(user.name.trim())[0]?.toUpperCase()}</span>
      <div>
        <bdi>{user.name}</bdi>
        <small>{user.provider === 'google' ? 'Google 帳號' : user.username}</small>
      </div>
      {children}
    </div>
  )
}
