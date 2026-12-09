import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CapsuleAI, createApiKeyResolver } from '../lib/capsule-ai.js'
import { CapsuleStore } from '../lib/capsules.js'
import { LIMITS, displayCols } from '../lib/profile.js'
import { SettingsStore } from '../lib/settings.js'
import { inject as pluginInject } from '../index.js'

const quiet = { info() {}, warn() {}, error() {} }

test('createApiKeyResolver 按 settings -> config -> credentials 解析，支持缓存失效，绝不读环境变量', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-key-'))
  const settings = new SettingsStore({ dir, log: quiet })
  let credCalls = 0
  let t = 1_000_000
  const ctx = {
    credentials: {
      resolve: async (name) => {
        assert.equal(name, 'DEEPSEEK_API_KEY')
        credCalls++
        return `sk-cred-${credCalls}`
      },
    },
  }
  const config = { apiKey: 'sk-cfg-11112222' }
  const resolver = createApiKeyResolver({ settings, config, ctx, log: quiet, now: () => t, cacheTtlMs: 60_000 })

  const prevEnv = process.env.DEEPSEEK_API_KEY
  process.env.DEEPSEEK_API_KEY = 'env-forbidden'
  try {
    settings.setApiKey('sk-set-99990000')
    let r = await resolver.resolve()
    assert.deepEqual(r, { key: 'sk-set-99990000', source: 'settings' })
    let st = await resolver.getStatus()
    assert.equal(st.configured, true)
    assert.equal(st.source, 'settings')
    assert.equal(st.masked, 'sk-••••0000')

    settings.setApiKey('')
    r = await resolver.resolve()
    assert.deepEqual(r, { key: 'sk-cfg-11112222', source: 'config' })

    config.apiKey = ''
    r = await resolver.resolve()
    assert.deepEqual(r, { key: 'sk-cred-1', source: 'credentials' })
    r = await resolver.resolve()
    assert.equal(credCalls, 1) // 60s 缓存生效

    t += 61_000
    r = await resolver.resolve()
    assert.equal(credCalls, 2) // 缓存过期重取

    resolver.invalidate()
    r = await resolver.resolve()
    assert.equal(credCalls, 3)

    // credentials 返回 { value } 对象形态也应正确解析
    const rObj = createApiKeyResolver({
      settings: new SettingsStore({ dir: mkdtempSync(join(tmpdir(), 'cb-key-obj-')) }),
      config: {},
      ctx: { credentials: { resolve: async () => ({ value: '  sk-obj-9876  ' }) } },
      log: quiet,
    })
    assert.deepEqual(await rObj.resolve(), { key: 'sk-obj-9876', source: 'credentials' })

    // index.js inject 必须为 Cordis v4 数组声明
    assert.equal(Array.isArray(pluginInject), true)
    assert.deepEqual(pluginInject, ['tools', 'llm', 'credentials'])

    // credentials 返回空时返回 none，绝不读 process.env
    const rEmpty = createApiKeyResolver({
      settings: new SettingsStore({ dir: mkdtempSync(join(tmpdir(), 'cb-key-empty-')) }),
      config: {},
      ctx: { credentials: { resolve: async () => '' } },
      log: quiet,
    })
    assert.deepEqual(await rEmpty.resolve(), { key: '', source: 'none' })
  } finally {
    if (prevEnv === undefined) delete process.env.DEEPSEEK_API_KEY
    else process.env.DEEPSEEK_API_KEY = prevEnv
  }
})

test('CapsuleAI 缺少 Key 时不丢原声并显式报错，补 Key 后重试成功（deepseek-chat 回退）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-ai-nokey-'))
  const capsules = new CapsuleStore({ dir, log: quiet })
  const settings = new SettingsStore({ dir, log: quiet })
  const keyResolver = createApiKeyResolver({ settings, log: quiet })

  const { entry } = capsules.addFromAdpcm({ deviceCapId: 1, ts: 1750000100, adpcmBuf: Buffer.alloc(400, 0x22) })

  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/tools/asr')) {
      return new Response(JSON.stringify({ text: '嗯那个下午三点找设计评审闪念原型' }), { status: 200 })
    }
    return new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            text: '下午三点找设计评审闪念原型',
            todoDraft: '三点与设计评审闪念原型并同步确认完整交互细节避免超长被截断',
          }),
        },
      }],
    }), { status: 200 })
  }

  const ai = new CapsuleAI({ capsules, keyResolver, fetchImpl, log: quiet })
  const failRes = await ai.process(entry.id)
  assert.equal(failRes.status, 'failed')
  assert.equal(failRes.errorStage, 'asr')
  assert.ok(failRes.error.includes('未配置 DeepSeek API Key'))
  assert.ok(capsules.getWav(entry.id))

  settings.setApiKey('sk-valid-key-1234')
  const okRes = await ai.process(entry.id)
  assert.equal(okRes.status, 'ready')
  assert.equal(okRes.rawText, '嗯那个下午三点找设计评审闪念原型')
  assert.equal(okRes.text, '下午三点找设计评审闪念原型')
  assert.ok(displayCols(okRes.todoDraft) <= LIMITS.memoCols)
  assert.ok(Buffer.byteLength(okRes.todoDraft, 'utf8') <= LIMITS.memo)
  assert.ok(capsules.getMarkdown().includes('下午三点找设计评审闪念原型'))
})

test('CapsuleAI ASR 成功但整理失败时保留 rawText，重试跳过 ASR 直接走 ctx.llm 整理', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-ai-orgfail-'))
  const capsules = new CapsuleStore({ dir, log: quiet })
  const settings = new SettingsStore({ dir, log: quiet })
  settings.setApiKey('sk-valid-key-5678')
  const keyResolver = createApiKeyResolver({ settings, log: quiet })

  const { entry } = capsules.addFromAdpcm({ deviceCapId: 2, ts: 1750000200, adpcmBuf: Buffer.alloc(400, 0x33) })

  let asrCount = 0
  let llmShouldFail = true
  const ctx = {
    llm: {
      listProviders: async () => [{ id: 'deepseek-account', defaultModel: 'deepseek-flash' }],
      prepareCall: async () => ({
        config: { provider: 'deepseek-account', model: 'deepseek-flash' },
        stream: async function* () {
          if (llmShouldFail) throw new Error('模型服务暂时不可用')
          yield { type: 'text-delta', text: '{"text":"整理后：复核插件包发布清单",' }
          yield { type: 'text-delta', text: '"todoDraft":"复核插件发版清单"}' }
        },
      }),
    },
  }
  const fetchImpl = async () => {
    asrCount++
    return new Response(JSON.stringify({ text: '早上记得过一遍插件发版清单' }), { status: 200 })
  }

  const ai = new CapsuleAI({ capsules, keyResolver, ctx, fetchImpl, log: quiet })
  const first = await ai.process(entry.id)
  assert.equal(asrCount, 1)
  assert.equal(first.status, 'failed')
  assert.equal(first.errorStage, 'organize')
  assert.equal(first.rawText, '早上记得过一遍插件发版清单')
  assert.ok(first.error.includes('模型服务暂时不可用'))

  llmShouldFail = false
  const second = await ai.process(entry.id)
  assert.equal(asrCount, 1) // 保留 rawText 时跳过重复 ASR
  assert.equal(second.status, 'ready')
  assert.equal(second.text, '整理后：复核插件包发布清单')
  assert.equal(second.todoDraft, '复核插件发版清单')
})

test('CapsuleAI 静音空语音标记 empty 且 401 时失效凭据缓存', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-ai-empty-'))
  const capsules = new CapsuleStore({ dir, log: quiet })
  let invalidated = 0
  const ctx = {
    credentials: {
      resolve: async () => {
        invalidated++
        return `sk-cred-${invalidated}`
      },
    },
  }
  const keyResolver = createApiKeyResolver({ ctx, log: quiet })
  const { entry } = capsules.addFromAdpcm({ deviceCapId: 3, ts: 1750000300, adpcmBuf: Buffer.alloc(400, 0x44) })

  let step = 0
  const fetchImpl = async () => {
    step++
    if (step === 1) return new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 })
    return new Response(JSON.stringify({ text: '   ' }), { status: 200 })
  }

  const ai = new CapsuleAI({ capsules, keyResolver, fetchImpl, log: quiet })
  const r1 = await ai.process(entry.id)
  assert.equal(r1.status, 'failed')
  assert.ok(r1.error.includes('无效或已过期'))

  const r2 = await ai.process(entry.id)
  assert.equal(invalidated, 2) // 401 触发缓存失效后重新解析
  assert.equal(r2.status, 'empty')
  assert.equal(capsules.getMarkdown(), '')
})

test('CapsuleAI 请求超时转为可读中文错误且不丢原声', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-ai-timeout-'))
  const capsules = new CapsuleStore({ dir, log: quiet })
  const settings = new SettingsStore({ dir, log: quiet })
  settings.setApiKey('sk-valid-key-9999')
  const keyResolver = createApiKeyResolver({ settings, log: quiet })
  const { entry } = capsules.addFromAdpcm({ deviceCapId: 4, ts: 1750000400, adpcmBuf: Buffer.alloc(400, 0x55) })

  let callStep = 0
  const fetchImpl = async () => {
    callStep++
    if (callStep === 1) throw new DOMException('timeout', 'TimeoutError')
    if (callStep === 2) return new Response(JSON.stringify({ text: '明天上午提交版本' }), { status: 200 })
    throw new DOMException('timeout', 'TimeoutError')
  }

  const ai = new CapsuleAI({ capsules, keyResolver, fetchImpl, log: quiet })
  const asrTimeout = await ai.process(entry.id)
  assert.equal(asrTimeout.status, 'failed')
  assert.equal(asrTimeout.errorStage, 'asr')
  assert.equal(asrTimeout.error, 'DeepSeek 语音识别超时，请重试')

  const orgTimeout = await ai.process(entry.id)
  assert.equal(orgTimeout.status, 'failed')
  assert.equal(orgTimeout.errorStage, 'organize')
  assert.equal(orgTimeout.rawText, '明天上午提交版本')
  assert.equal(orgTimeout.error, 'AI 整理超时，请重试')
})

test('CapsuleAI 调用 Harness ctx.llm 时传 content blocks、关闭推理并忽略 reasoning-delta', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-ai-llm-blocks-'))
  const capsules = new CapsuleStore({ dir, log: quiet })
  const { entry } = capsules.addFromAdpcm({ deviceCapId: 5, ts: 1750000500, adpcmBuf: Buffer.alloc(400, 0x66) })
  capsules.updateEntry(entry.id, { status: 'failed', rawText: '记得帮老婆买鸡蛋，然后给她煮。', errorStage: 'organize' })

  let pickedControls = null
  let capturedMessages = null
  const ctx = {
    llm: {
      listProviders: () => [{ id: 'deepseek-account' }],
      prepareCall: async (_opts, _signal, adjust) => {
        pickedControls = adjust({ reasoningEffort: 'high' }, { reasoning: { efforts: [{ id: 'off' }, { id: 'high' }] } })
        return {
          config: { provider: 'deepseek-account', model: 'deepseek-flash', ...pickedControls },
          stream: async function* (options) {
            capturedMessages = options.messages
            yield { type: 'reasoning-delta', text: '思考中不应拼入正文' }
            yield { type: 'text-delta', text: '{"text":"帮老婆买鸡蛋并煮好","todoDraft":"帮老婆买鸡蛋并煮好"}' }
          },
        }
      },
    },
  }

  const ai = new CapsuleAI({ capsules, keyResolver: createApiKeyResolver({ log: quiet }), ctx, log: quiet })
  const done = await ai.process(entry.id)
  assert.equal(pickedControls.reasoningEffort, 'off')
  assert.deepEqual(capturedMessages, [{ role: 'user', content: [{ type: 'text', text: '记得帮老婆买鸡蛋，然后给她煮。' }] }])
  assert.equal(done.status, 'ready')
  assert.equal(done.text, '帮老婆买鸡蛋并煮好')
  assert.equal(done.todoDraft, '帮老婆买鸡蛋并煮好')
})
