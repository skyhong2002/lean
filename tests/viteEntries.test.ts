import { describe, expect, it } from 'vitest'
import config from '../vite.config'

describe('Vite dependency discovery', () => {
  it.each([
    ['development', 'src/main.tsx'],
    ['account', 'src/main.tsx'],
    ['production-play', 'src/play/main.tsx'],
    ['live', 'src/lab/main.tsx'],
    ['lab', 'src/lab/main.tsx'],
  ])('limits %s to its source entry instead of scanning archived HTML', (mode, entry) => {
    const options = config({ command: 'serve', mode })
    expect(options.optimizeDeps?.entries).toEqual([entry])
  })
})
