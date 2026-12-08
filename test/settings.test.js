import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SettingsStore, maskApiKey } from '../lib/settings.js'

test('SettingsStore 写入 0600 权限、修剪空白、重开持久化及清除回退', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-set-'))
  const s1 = new SettingsStore({ dir })
  assert.equal(s1.getApiKey(), '')

  s1.setApiKey('  sk-test-abcdef1234  ')
  assert.equal(s1.getApiKey(), 'sk-test-abcdef1234')

  const file = join(dir, 'settings.json')
  const mode = statSync(file).mode & 0o777
  assert.equal(mode, 0o600)

  const s2 = new SettingsStore({ dir })
  assert.equal(s2.getApiKey(), 'sk-test-abcdef1234')

  s2.setApiKey('')
  assert.equal(s2.getApiKey(), '')
  const s3 = new SettingsStore({ dir })
  assert.equal(s3.getApiKey(), '')
})

test('SettingsStore 损坏 JSON 显式告警并回退空值且不读取环境变量', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-set-bad-'))
  writeFileSync(join(dir, 'settings.json'), '{bad json')
  const warns = []
  const prevEnv = process.env.DEEPSEEK_API_KEY
  process.env.DEEPSEEK_API_KEY = 'env-ignored'
  try {
    const store = new SettingsStore({ dir, log: { warn: (m) => warns.push(m) } })
    assert.equal(store.getApiKey(), '')
    assert.equal(warns.length, 1)
  } finally {
    if (prevEnv === undefined) delete process.env.DEEPSEEK_API_KEY
    else process.env.DEEPSEEK_API_KEY = prevEnv
  }
})

test('SettingsStore 写盘失败时抛错且内存保留旧 Key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-set-fail-'))
  const badTarget = join(dir, 'not-a-dir')
  writeFileSync(badTarget, 'file')
  const failing = new SettingsStore({ dir: badTarget })
  failing.apiKey = 'sk-old-11112222'
  assert.throws(() => failing.setApiKey('sk-new-33334444'))
  assert.equal(failing.getApiKey(), 'sk-old-11112222')
})

test('maskApiKey 正确脱敏且 package.json 声明 @deepseek-ai/schemastery', () => {
  assert.equal(maskApiKey(''), '')
  assert.equal(maskApiKey('sk-1234567890abcd'), 'sk-••••abcd')
  assert.equal(maskApiKey('123456'), '••••3456')
  assert.equal(maskApiKey('abc'), '••••')

  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '^3.18.1')
})
