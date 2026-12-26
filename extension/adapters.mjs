export const PLATFORM_ADAPTERS = Object.freeze([
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    selectors: [
      '#prompt-textarea',
      'div[contenteditable="true"][id="prompt-textarea"]',
      'textarea[data-id="root"]',
      'form textarea'
    ]
  },
  {
    id: 'grok',
    name: 'Grok',
    hosts: ['grok.com', 'x.com', 'twitter.com'],
    hostPathPrefixes: {
      'x.com': ['/i/grok'],
      'twitter.com': ['/i/grok']
    },
    selectors: [
      'textarea[aria-label*="Grok" i]',
      'textarea[placeholder*="Ask" i]',
      'textarea[placeholder*="问" i]',
      'div[contenteditable="true"][role="textbox"]',
      'form textarea'
    ]
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    hosts: ['chat.deepseek.com'],
    selectors: [
      '#chat-input',
      'textarea[placeholder*="DeepSeek" i]',
      'textarea[placeholder*="发送消息"]',
      'textarea'
    ]
  },
  {
    id: 'claude',
    name: 'Claude',
    hosts: ['claude.ai'],
    selectors: [
      'div.ProseMirror[contenteditable="true"]',
      'div[contenteditable="true"][data-testid]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea'
    ]
  },
  {
    id: 'gemini',
    name: 'Gemini',
    hosts: ['gemini.google.com', 'aistudio.google.com'],
    selectors: [
      'rich-textarea div[contenteditable="true"]',
      'div.ql-editor[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea'
    ]
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    hosts: ['antigravity.google'],
    hostSuffix: '.antigravity.google',
    selectors: [
      'div[contenteditable="true"][role="textbox"]',
      'textarea[placeholder]',
      'div[contenteditable="true"]',
      'textarea'
    ]
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    hosts: ['www.perplexity.ai', 'perplexity.ai'],
    selectors: [
      '#ask-input',
      'div[contenteditable="true"][role="textbox"]',
      'textarea'
    ]
  },
  {
    id: 'kimi',
    name: 'Kimi',
    hosts: ['kimi.moonshot.cn', 'kimi.com'],
    selectors: [
      'div.chat-input-editor[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea'
    ]
  }
])

export const GENERIC_ADAPTER = Object.freeze({
  id: 'generic',
  name: 'Generic',
  hosts: [],
  selectors: [
    'div[contenteditable="true"][role="textbox"]',
    'textarea[data-testid*="prompt" i]',
    'textarea[placeholder]',
    'div.ProseMirror[contenteditable="true"]',
    'textarea'
  ]
})

export function matchAdapter(hostname) {
  const host = typeof hostname === 'string' ? hostname.trim().toLowerCase() : ''
  if (!host) return GENERIC_ADAPTER
  for (const adapter of PLATFORM_ADAPTERS) {
    if (adapter.hosts.includes(host)) return adapter
    if (adapter.hostSuffix && host.endsWith(adapter.hostSuffix)) return adapter
  }
  return GENERIC_ADAPTER
}

export function isVisibleEditable(el) {
  if (!el || el.disabled || el.readOnly) return false
  const tag = String(el.tagName || '').toUpperCase()
  const isTextInput = tag === 'TEXTAREA'
  const isEditable = Boolean(el.isContentEditable) || el.getAttribute?.('contenteditable') === 'true'
  if (!isTextInput && !isEditable) return false
  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
  if (rect && (rect.width < 80 || rect.height < 24)) return false
  return true
}

export function isAllowedPath(adapter, hostname, pathname) {
  const host = typeof hostname === 'string' ? hostname.trim().toLowerCase() : ''
  const rules = adapter?.hostPathPrefixes?.[host]
  if (!Array.isArray(rules) || rules.length === 0) return true
  if (typeof pathname !== 'string' || !pathname) return false
  return rules.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}?`))
}

export function findComposer(doc, hostname, pathname = '') {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null
  const adapter = matchAdapter(hostname)
  if (!isAllowedPath(adapter, hostname, pathname)) return null
  for (const selector of adapter.selectors) {
    const nodes = Array.from(doc.querySelectorAll(selector))
    const match = nodes.find(isVisibleEditable)
    if (match) return { element: match, adapter }
  }
  if (adapter.id !== 'generic') {
    for (const selector of GENERIC_ADAPTER.selectors) {
      const nodes = Array.from(doc.querySelectorAll(selector))
      const match = nodes.find(isVisibleEditable)
      if (match) return { element: match, adapter }
    }
  }
  return null
}

export function readComposerText(el) {
  if (!el) return ''
  const tag = String(el.tagName || '').toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'INPUT') {
    return typeof el.value === 'string' ? el.value : ''
  }
  return typeof el.innerText === 'string'
    ? el.innerText
    : typeof el.textContent === 'string'
      ? el.textContent
      : ''
}

export function writeComposerText(el, nextText) {
  if (!el || typeof nextText !== 'string') return false
  const tag = String(el.tagName || '').toUpperCase()
  const win = el.ownerDocument?.defaultView ?? globalThis
  if (typeof el.focus === 'function') el.focus()

  if (tag === 'TEXTAREA' || tag === 'INPUT') {
    const proto = tag === 'TEXTAREA' ? win.HTMLTextAreaElement?.prototype : win.HTMLInputElement?.prototype
    const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null
    if (setter) {
      setter.call(el, nextText)
    } else {
      el.value = nextText
    }
    if (typeof win.Event === 'function' && typeof el.dispatchEvent === 'function') {
      el.dispatchEvent(new win.Event('input', { bubbles: true }))
      el.dispatchEvent(new win.Event('change', { bubbles: true }))
    }
    return true
  }

  const doc = el.ownerDocument
  if (doc && typeof doc.execCommand === 'function' && typeof win.getSelection === 'function') {
    try {
      const range = doc.createRange()
      range.selectNodeContents(el)
      const sel = win.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      if (doc.execCommand('insertText', false, nextText)) {
        return true
      }
    } catch {}
  }

  el.textContent = nextText
  if (typeof win.InputEvent === 'function' && typeof el.dispatchEvent === 'function') {
    el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: nextText }))
  } else if (typeof win.Event === 'function' && typeof el.dispatchEvent === 'function') {
    el.dispatchEvent(new win.Event('input', { bubbles: true }))
  }
  return true
}
