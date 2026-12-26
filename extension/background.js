import { DEFAULT_CONFIG, formatError, polishWithConfig } from './core.mjs'

async function getConfig() {
  const stored = await chrome.storage.local.get(['apiBaseUrl', 'apiKey', 'model'])
  return {
    apiBaseUrl: stored.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    apiKey: stored.apiKey || '',
    model: stored.model || DEFAULT_CONFIG.model
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false

  if (message.type === 'prompt-spark:polish') {
    ;(async () => {
      try {
        const config = await getConfig()
        const result = await polishWithConfig(message.text, config)
        sendResponse({ ok: true, text: result, model: config.model })
      } catch (err) {
        sendResponse({ ok: false, error: formatError(err) })
      }
    })()
    return true
  }

  if (message.type === 'prompt-spark:test-connection') {
    ;(async () => {
      try {
        const config = {
          apiBaseUrl: message.config?.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
          apiKey: message.config?.apiKey || '',
          model: message.config?.model || DEFAULT_CONFIG.model
        }
        const text = await polishWithConfig('帮我写个请假条', config, { timeoutMs: 25000 })
        sendResponse({ ok: true, sample: text.slice(0, 80) })
      } catch (err) {
        sendResponse({ ok: false, error: formatError(err) })
      }
    })()
    return true
  }

  return false
})
