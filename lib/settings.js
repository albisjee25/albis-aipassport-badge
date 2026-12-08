// 本地语音 Key 设置存储（0600 权限原子落盘，绝不读取 process.env）。
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function maskApiKey(key) {
  const s = String(key ?? '').trim()
  if (!s) return ''
  if (s.length >= 10) return `${s.slice(0, 3)}••••${s.slice(-4)}`
  if (s.length >= 5) return `••••${s.slice(-4)}`
  return '••••'
}

export class SettingsStore {
  constructor({ dir = null, log = console } = {}) {
    this.dir = dir || null
    this.file = dir ? join(dir, 'settings.json') : null
    this.log = log
    this.apiKey = ''

    if (this.file && existsSync(this.file)) {
      try {
        const raw = JSON.parse(readFileSync(this.file, 'utf8'))
        this.apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey.trim() : ''
      } catch (err) {
        this.log?.warn?.(`[badge][settings] 读取 settings.json 失败：${err.message}`)
        this.apiKey = ''
      }
    }
  }

  getApiKey() {
    return this.apiKey
  }

  setApiKey(nextKey) {
    const clean = typeof nextKey === 'string' ? nextKey.trim() : ''
    if (this.file) {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      writeFileSync(tmp, JSON.stringify({ apiKey: clean }, null, 2), { mode: 0o600 })
      chmodSync(tmp, 0o600)
      renameSync(tmp, this.file)
      chmodSync(this.file, 0o600)
    }
    this.apiKey = clean
    return this.apiKey
  }
}
