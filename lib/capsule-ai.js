// 闪念云端转写与 AI 整理：自主 Key 解析（绝不读取 process.env）、DeepSeek ASR、ctx.llm / Chat 整理与串行队列。
import { LIMITS, cutCols } from './profile.js'
import { maskApiKey } from './settings.js'

const DEFAULT_ASR_URL = 'https://api.deepseek.com/v1/tools/asr'
const DEFAULT_CHAT_URL = 'https://api.deepseek.com/chat/completions'
const REASONING_OFF_RE = /^(none|off|minimal|disabled|low)$/i

const ORGANIZE_SYSTEM_PROMPT = [
  '你是一个个人语音闪念整理助手。请将用户的口语转写整理为一条简洁、清晰、可读的中文闪念正文，并提炼一条用于工牌屏幕显示的待办行动短句。',
  '严格输出 JSON 对象，格式为：{"text":"整理后的单行正文","todoDraft":"提炼的待办短句"}',
  '要求：',
  '1. text 去除「嗯、那个、就是」等口语废词，补全标点，保留原意与关键信息，不杜撰内容，不换行。',
  '2. todoDraft 必须控制在 20 个汉字（40 个显示列）以内，简明扼要，可直接作为待办事项。',
].join('\n')

function parseJsonBody(rawText) {
  const s = String(rawText ?? '').trim()
  if (!s) return null
  try { return JSON.parse(s) } catch (err) { return { _parseError: err.message, _raw: s } }
}

function parseOrganizeJson(content) {
  let s = String(content ?? '').trim()
  if (!s) throw new Error('AI 返回内容为空，请重试')
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const match = s.match(/\{[\s\S]*\}/)
  const candidate = match ? match[0] : s
  try {
    const obj = JSON.parse(candidate)
    if (!obj || typeof obj !== 'object') throw new Error('结果不是 JSON 对象')
    return obj
  } catch (err) {
    throw new Error(`AI 整理返回非合法 JSON（${err.message}），请重试`)
  }
}

function cleanSingleLine(s) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function formatStageError(err, stage) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return stage === 'asr' ? 'DeepSeek 语音识别超时，请重试' : 'AI 整理超时，请重试'
  }
  if (err instanceof TypeError && /fetch/i.test(err.message)) {
    return stage === 'asr' ? 'DeepSeek 语音识别网络连接失败，请检查网络后重试' : 'AI 整理网络连接失败，请检查网络后重试'
  }
  return err?.message || (stage === 'asr' ? '语音识别失败，请重试' : '文案整理失败，请重试')
}

function pickModelName(entry) {
  if (typeof entry?.defaultModel === 'string' && entry.defaultModel.trim()) return entry.defaultModel.trim()
  const firstModel = Array.isArray(entry?.models) ? entry.models[0] : null
  if (typeof firstModel === 'string' && firstModel.trim()) return firstModel.trim()
  if (typeof firstModel?.id === 'string' && firstModel.id.trim()) return firstModel.id.trim()
  return 'deepseek-flash'
}

function pickProviderRoute(providers = []) {
  const list = Array.isArray(providers) ? providers.filter(Boolean) : []
  if (!list.length) return { provider: 'deepseek-account', model: 'deepseek-flash' }

  const ids = list.map((p) => (typeof p === 'string' ? { id: p } : p))
  const exact = ids.find((p) => (p.id || p.name) === 'deepseek-account')
  if (exact) return { provider: 'deepseek-account', model: pickModelName(exact) }

  const ds = ids.find((p) => String(p.id || p.name || '').toLowerCase().includes('deepseek'))
  if (ds) return { provider: ds.id || ds.name, model: pickModelName(ds) }

  const first = ids[0]
  return { provider: first.id || first.name, model: pickModelName(first) }
}

export function createApiKeyResolver({
  settings = null,
  config = {},
  ctx = null,
  log = console,
  now = () => Date.now(),
  cacheTtlMs = 60_000,
} = {}) {
  let credCache = null

  const invalidate = () => {
    credCache = null
  }

  const resolve = async () => {
    const fromSettings = String(settings?.getApiKey?.() ?? '').trim()
    if (fromSettings) return { key: fromSettings, source: 'settings' }

    const fromConfig = typeof config?.apiKey === 'string' ? config.apiKey.trim() : ''
    if (fromConfig) return { key: fromConfig, source: 'config' }

    if (ctx?.credentials?.resolve) {
      const t = now()
      if (credCache && credCache.expiresAt > t && credCache.key) {
        return { key: credCache.key, source: 'credentials' }
      }
      try {
        const raw = await ctx.credentials.resolve('DEEPSEEK_API_KEY')
        const resolved = String(typeof raw === 'string' ? raw : (raw?.value ?? '')).trim()
        if (resolved) {
          credCache = { key: resolved, expiresAt: t + cacheTtlMs }
          return { key: resolved, source: 'credentials' }
        }
        credCache = null
      } catch (err) {
        credCache = null
        log?.warn?.(`[badge][capsule] 读取 Harness 凭据失败：${err.message}`)
      }
    }

    return { key: '', source: 'none' }
  }

  const getStatus = async () => {
    const { key, source } = await resolve()
    return {
      configured: Boolean(key),
      source,
      masked: maskApiKey(key),
    }
  }

  return { resolve, getStatus, invalidate }
}

export class CapsuleAI {
  constructor({
    capsules,
    keyResolver,
    ctx = null,
    fetchImpl = globalThis.fetch,
    log = console,
    asrUrl = DEFAULT_ASR_URL,
    chatUrl = DEFAULT_CHAT_URL,
    timeoutMs = 30_000,
  }) {
    this.capsules = capsules
    this.keyResolver = keyResolver
    this.ctx = ctx
    this.fetchImpl = fetchImpl
    this.log = log
    this.asrUrl = asrUrl
    this.chatUrl = chatUrl
    this.timeoutMs = timeoutMs
    this.queue = []
    this.runningId = null
    this.processing = false
  }

  isActive(id) {
    return this.runningId === id || this.queue.some((j) => j.id === id)
  }

  enqueue(id, { forceAsr = false } = {}) {
    if (!this.capsules.get(id)) return false
    const existing = this.queue.find((j) => j.id === id)
    if (existing) {
      if (forceAsr) existing.forceAsr = true
      return true
    }
    if (this.runningId === id) return false
    this.queue.push({ id, forceAsr: Boolean(forceAsr) })
    this._drain().catch((err) => {
      this.log?.warn?.(`[badge][capsule] 队列调度异常：${err.message}`)
    })
    return true
  }

  async _drain() {
    if (this.processing) return
    this.processing = true
    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift()
        this.runningId = job.id
        try {
          await this.process(job.id, { forceAsr: job.forceAsr })
        } catch (err) {
          this.log?.warn?.(`[badge][capsule] 处理异常 id=${job.id} err=${err.message}`)
        } finally {
          this.runningId = null
        }
      }
    } finally {
      this.processing = false
    }
  }

  async _runAsr(entry, wavBuf, key) {
    const form = new FormData()
    form.append('file', new Blob([wavBuf], { type: 'audio/wav' }), entry.filename || 'capsule.wav')
    const resp = await this.fetchImpl(this.asrUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (resp.status === 401 || resp.status === 403) {
      this.keyResolver.invalidate()
      throw new Error('DeepSeek API Key 无效或已过期，请检查后重试')
    }
    const rawBody = await resp.text()
    const data = parseJsonBody(rawBody)
    if (!resp.ok) {
      const detail = data?.error?.message || data?.detail || data?.message || rawBody.slice(0, 120) || `HTTP ${resp.status}`
      throw new Error(`DeepSeek 语音识别失败（HTTP ${resp.status}）：${detail}`)
    }
    if (data?._parseError) {
      throw new Error(`DeepSeek 语音识别返回非 JSON：${data._parseError}`)
    }
    return String(data?.text ?? data?.transcript ?? data?.data?.text ?? '').trim()
  }

  async _organizeViaHarnessLlm(rawText) {
    const signal = AbortSignal.timeout(this.timeoutMs)
    const providers = this.ctx.llm.listProviders ? await this.ctx.llm.listProviders() : []
    const { provider, model } = pickProviderRoute(providers)
    const call = await this.ctx.llm.prepareCall(
      { provider, model, maxTokens: 2000 },
      signal,
      (controls, modelInfo) => {
        const efforts = modelInfo?.reasoning?.efforts ?? []
        if (!efforts.length) return controls
        const pick = efforts.find((e) => REASONING_OFF_RE.test(e.id)) ?? efforts[0]
        return { ...controls, reasoningEffort: pick.id }
      },
    )
    const stream = call.stream({
      ...(call?.config || {}),
      system: ORGANIZE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: [{ type: 'text', text: rawText }] }],
      signal,
    })
    let out = ''
    const seenTypes = new Set()
    for await (const chunk of stream) {
      if (typeof chunk === 'string') {
        out += chunk
        continue
      }
      if (chunk?.type) seenTypes.add(chunk.type)
      if (chunk?.type === 'text-delta') out += String(chunk.text ?? '')
      else if (chunk?.type === 'error') {
        throw new Error(chunk?.error?.message || chunk?.message || 'Harness 模型返回错误')
      } else if (!chunk?.type && chunk?.text !== undefined) {
        out += String(chunk.text ?? '')
      }
    }
    if (!out.trim()) {
      this.log?.warn?.(`[badge][capsule] harness llm empty output provider=${provider} model=${model} types=${[...seenTypes].join(',') || 'none'}`)
    }
    return parseOrganizeJson(out)
  }

  async _organizeViaChatApi(rawText) {
    const { key } = await this.keyResolver.resolve()
    if (!key) {
      throw new Error('未配置 DeepSeek API Key，请在本页「语音 Key」或 Harness 插件设置中填写后重试')
    }
    const resp = await this.fetchImpl(this.chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: ORGANIZE_SYSTEM_PROMPT },
          { role: 'user', content: rawText },
        ],
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (resp.status === 401 || resp.status === 403) {
      this.keyResolver.invalidate()
      throw new Error('DeepSeek API Key 无效或已过期，请检查后重试')
    }
    const rawBody = await resp.text()
    const data = parseJsonBody(rawBody)
    if (!resp.ok) {
      const detail = data?.error?.message || data?.detail || data?.message || rawBody.slice(0, 120) || `HTTP ${resp.status}`
      throw new Error(`AI 整理失败（HTTP ${resp.status}）：${detail}`)
    }
    if (data?._parseError) {
      throw new Error(`AI 整理接口返回非 JSON：${data._parseError}`)
    }
    const content = data?.choices?.[0]?.message?.content ?? ''
    return parseOrganizeJson(content)
  }

  async process(id, { forceAsr = false } = {}) {
    let entry = this.capsules.get(id)
    if (!entry) return null

    if (forceAsr || !String(entry.rawText || '').trim()) {
      const wav = this.capsules.getWav(id)
      if (!wav) {
        const msg = '找不到原声 WAV 文件'
        this.log?.warn?.(`[badge][capsule] asr fail id=${id} status=missing_wav err=${msg}`)
        return this.capsules.updateEntry(id, { status: 'failed', errorStage: 'asr', error: msg })
      }
      entry = this.capsules.updateEntry(id, { status: 'transcribing', error: '', errorStage: '' })
      if (!entry) return null

      const { key } = await this.keyResolver.resolve()
      if (!key) {
        const msg = '未配置 DeepSeek API Key，请在本页「语音 Key」或 Harness 插件设置中填写后重试'
        this.log?.warn?.(`[badge][capsule] asr fail id=${id} status=no_key err=${msg}`)
        return this.capsules.updateEntry(id, { status: 'failed', errorStage: 'asr', error: msg })
      }

      let rawText = ''
      try {
        rawText = await this._runAsr(entry, wav.wavBuf, key)
      } catch (err) {
        const msg = formatStageError(err, 'asr')
        this.log?.warn?.(`[badge][capsule] asr fail id=${id} err=${msg}`)
        return this.capsules.updateEntry(id, { status: 'failed', errorStage: 'asr', error: msg })
      }

      if (!rawText) {
        this.log?.info?.(`[badge][capsule] asr ok id=${id} chars=0 empty=true`)
        return this.capsules.updateEntry(id, {
          status: 'empty',
          rawText: '',
          text: '',
          todoDraft: '',
          error: '',
          errorStage: '',
        })
      }

      entry = this.capsules.updateEntry(id, { rawText })
      if (!entry) return null
      this.log?.info?.(`[badge][capsule] asr ok id=${id} chars=${rawText.length}`)
    }

    entry = this.capsules.updateEntry(id, { status: 'organizing', error: '', errorStage: '' })
    if (!entry) return null

    const via = this.ctx?.llm?.prepareCall ? 'ctx.llm' : 'deepseek-chat'
    try {
      const parsed = via === 'ctx.llm'
        ? await this._organizeViaHarnessLlm(entry.rawText)
        : await this._organizeViaChatApi(entry.rawText)
      const cleanText = cleanSingleLine(parsed.text)
      if (!cleanText) throw new Error('AI 整理结果为空，请重试')
      const rawDraft = cleanSingleLine(parsed.todoDraft) || cleanText
      const todoDraft = cutCols(rawDraft, LIMITS.memoCols, LIMITS.memo) || cutCols(cleanText, LIMITS.memoCols, LIMITS.memo)
      this.log?.info?.(`[badge][capsule] organize ok id=${id} via=${via}`)
      return this.capsules.updateEntry(id, {
        status: 'ready',
        rawText: entry.rawText,
        text: cleanText,
        todoDraft,
        error: '',
        errorStage: '',
      })
    } catch (err) {
      const msg = formatStageError(err, 'organize')
      this.log?.warn?.(`[badge][capsule] organize fail id=${id} via=${via} err=${msg}`)
      return this.capsules.updateEntry(id, {
        status: 'failed',
        rawText: entry.rawText,
        errorStage: 'organize',
        error: msg,
      })
    }
  }
}
