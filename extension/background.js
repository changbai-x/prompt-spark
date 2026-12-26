import {
  DEFAULT_CONFIG,
  PROMPT_MODES,
  checkPreservedTokens,
  formatError,
  formatMissingWarning,
  polishWithConfig
} from './core.mjs'

async function getConfig() {
  const stored = await chrome.storage.local.get(['apiBaseUrl', 'apiKey', 'model', 'mode'])
  const mode = PROMPT_MODES[stored.mode] ? stored.mode : DEFAULT_CONFIG.mode
  return {
    apiBaseUrl: stored.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    apiKey: stored.apiKey || '',
    model: stored.model || DEFAULT_CONFIG.model,
    mode
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false

  if (message.type === 'prompt-spark:polish') {
    ;(async () => {
      try {
        const config = await getConfig()
        const result = await polishWithConfig(message.text, config)
        const warning = formatMissingWarning(checkPreservedTokens(message.text, result))
        sendResponse({
          ok: true,
          text: result,
          model: config.model,
          mode: config.mode,
          modeLabel: PROMPT_MODES[config.mode]?.label || config.mode,
          warning
        })
      } catch (err) {
        sendResponse({ ok: false, error: formatError(err) })
      }
    })()
    return true
  }

  if (message.type === 'prompt-spark:test-connection') {
    ;(async () => {
      try {
        const mode = PROMPT_MODES[message.config?.mode] ? message.config.mode : DEFAULT_CONFIG.mode
        const config = {
          apiBaseUrl: message.config?.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
          apiKey: message.config?.apiKey || '',
          model: message.config?.model || DEFAULT_CONFIG.model,
          mode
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
