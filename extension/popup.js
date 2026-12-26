import { DEFAULT_CONFIG, PROMPT_MODES, normalizeBaseUrl } from './core.mjs'

const apiBaseUrlEl = document.getElementById('apiBaseUrl')
const modelEl = document.getElementById('model')
const modeEl = document.getElementById('mode')
const apiKeyEl = document.getElementById('apiKey')
const statusEl = document.getElementById('status')
const saveBtn = document.getElementById('saveBtn')
const testBtn = document.getElementById('testBtn')

function setStatus(text, isError = false) {
  statusEl.textContent = text
  statusEl.style.color = isError ? '#b91c1c' : '#065f46'
}

async function load() {
  const stored = await chrome.storage.local.get(['apiBaseUrl', 'apiKey', 'model', 'mode'])
  apiBaseUrlEl.value = stored.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl
  modelEl.value = stored.model || DEFAULT_CONFIG.model
  modeEl.value = PROMPT_MODES[stored.mode] ? stored.mode : DEFAULT_CONFIG.mode
  apiKeyEl.value = stored.apiKey || ''
}

function readForm() {
  const mode = PROMPT_MODES[modeEl.value] ? modeEl.value : DEFAULT_CONFIG.mode
  return {
    apiBaseUrl: normalizeBaseUrl(apiBaseUrlEl.value),
    model: modelEl.value.trim() || DEFAULT_CONFIG.model,
    mode,
    apiKey: apiKeyEl.value.trim()
  }
}

saveBtn.addEventListener('click', async () => {
  try {
    const config = readForm()
    await chrome.storage.local.set(config)
    setStatus('已保存到浏览器本地。')
  } catch (err) {
    setStatus(err.message || '保存失败', true)
  }
})

testBtn.addEventListener('click', async () => {
  try {
    const config = readForm()
    setStatus('正在测试连接…')
    const res = await chrome.runtime.sendMessage({
      type: 'prompt-spark:test-connection',
      config
    })
    if (!res?.ok) {
      setStatus(`连接失败：${res?.error || '未知错误'}`, true)
      return
    }
    setStatus(`连接成功！示例输出：${res.sample}`)
  } catch (err) {
    setStatus(`测试失败：${err.message || '未知错误'}`, true)
  }
})

load()
