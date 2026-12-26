(() => {
  if (globalThis.__promptSparkLoaded) return
  globalThis.__promptSparkLoaded = true

  const SVG_NS = 'http://www.w3.org/2000/svg'
  let activeEl = null
  let activeAdapterName = 'Chat'
  let busy = false
  let hostEl = null
  let shadow = null
  let sparkBtn = null
  let modalEl = null
  let toastEl = null
  let toastTimer = null
  let resizeObserver = null
  let adapterMod = null

  function createSparkSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '16')
    svg.setAttribute('height', '16')
    svg.setAttribute('fill', 'currentColor')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', 'M10 3Q11 12 20 13Q11 14 10 23Q9 14 0 13Q9 12 10 3M19 0Q20 4 24 5Q20 6 19 10Q18 6 14 5Q18 4 19 0')
    svg.appendChild(path)
    return svg
  }

  function ensureUi() {
    if (hostEl) return
    hostEl = document.createElement('div')
    hostEl.id = 'prompt-spark-host'
    shadow = hostEl.attachShadow({ mode: 'closed' })

    const style = document.createElement('style')
    style.textContent = `
      .ps-btn {
        position: fixed;
        z-index: 2147483640;
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        border: 1px solid rgba(125, 125, 125, 0.28);
        background: rgba(255, 255, 255, 0.92);
        color: #1f2937;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
        transition: transform 0.12s ease, opacity 0.12s ease, background 0.12s ease;
        padding: 0;
      }
      .ps-btn:hover { transform: scale(1.08); background: #fff; }
      .ps-btn[data-busy="true"] { opacity: 0.55; cursor: progress; }
      .ps-toast {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 2147483646;
        max-width: 340px;
        padding: 10px 14px;
        border-radius: 10px;
        background: #111827;
        color: #f9fafb;
        font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
        display: none;
      }
      .ps-toast[data-type="error"] { background: #7f1d1d; }
      .ps-toast[data-type="warning"] { background: #78350f; }
      .ps-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        background: rgba(0, 0, 0, 0.42);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .ps-card {
        width: min(560px, 100%);
        max-height: 80vh;
        background: #ffffff;
        color: #111827;
        border-radius: 14px;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.3);
        font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .ps-head {
        padding: 14px 18px;
        font-weight: 600;
        border-bottom: 1px solid #e5e7eb;
      }
      .ps-warn {
        margin: 12px 18px 0;
        padding: 8px 12px;
        border-radius: 8px;
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fcd34d;
        font-size: 12px;
      }
      .ps-body {
        padding: 14px 18px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-word;
        background: #f9fafb;
        margin: 14px 18px;
        border-radius: 8px;
        border: 1px solid #e5e7eb;
        font-size: 13px;
      }
      .ps-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        padding: 0 18px 16px;
      }
      .ps-actions button {
        padding: 7px 14px;
        border-radius: 8px;
        border: 1px solid #d1d5db;
        background: #fff;
        color: #111827;
        cursor: pointer;
        font-size: 13px;
      }
      .ps-actions button.primary {
        border-color: #111827;
        background: #111827;
        color: #fff;
      }
    `
    shadow.appendChild(style)

    sparkBtn = document.createElement('button')
    sparkBtn.type = 'button'
    sparkBtn.className = 'ps-btn'
    sparkBtn.title = 'Prompt Spark：润色当前提示词'
    sparkBtn.setAttribute('aria-label', '润色提示词')
    sparkBtn.appendChild(createSparkSvg())
    sparkBtn.addEventListener('click', ev => {
      ev.preventDefault()
      ev.stopPropagation()
      onSparkClick()
    })
    shadow.appendChild(sparkBtn)

    toastEl = document.createElement('div')
    toastEl.className = 'ps-toast'
    shadow.appendChild(toastEl)

    document.documentElement.appendChild(hostEl)
  }

  function showToast(message, type = 'info') {
    ensureUi()
    toastEl.textContent = message
    toastEl.dataset.type = type
    toastEl.style.display = 'block'
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastEl.style.display = 'none'
    }, type === 'error' ? 4500 : 2800)
  }

  function closeModal() {
    if (modalEl) {
      modalEl.remove()
      modalEl = null
    }
  }

  function showPreview(resultText, meta, onApply) {
    ensureUi()
    closeModal()
    const backdrop = document.createElement('div')
    backdrop.className = 'ps-backdrop'

    const card = document.createElement('div')
    card.className = 'ps-card'

    const head = document.createElement('div')
    head.className = 'ps-head'
    const modeSuffix = meta.modeLabel ? ` · ${meta.modeLabel}` : ''
    head.textContent = `✦ 润色预览（${meta.adapterName}${modeSuffix} · ${meta.model || 'API'}）`

    let warnEl = null
    if (meta.warning) {
      warnEl = document.createElement('div')
      warnEl.className = 'ps-warn'
      warnEl.textContent = meta.warning
    }

    const body = document.createElement('div')
    body.className = 'ps-body'
    body.textContent = resultText

    const actions = document.createElement('div')
    actions.className = 'ps-actions'

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.textContent = '取消'
    cancelBtn.addEventListener('click', closeModal)

    const copyBtn = document.createElement('button')
    copyBtn.type = 'button'
    copyBtn.textContent = '仅复制'
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(resultText)
        showToast('已复制到剪贴板')
      } catch {
        showToast('复制失败，请手动选中文本', 'error')
      }
      closeModal()
    })

    const applyBtn = document.createElement('button')
    applyBtn.type = 'button'
    applyBtn.className = 'primary'
    applyBtn.textContent = '填回草稿'
    applyBtn.addEventListener('click', () => {
      closeModal()
      onApply()
    })

    actions.append(cancelBtn, copyBtn, applyBtn)
    card.append(head)
    if (warnEl) card.append(warnEl)
    card.append(body, actions)
    backdrop.appendChild(card)
    backdrop.addEventListener('click', ev => {
      if (ev.target === backdrop) closeModal()
    })
    shadow.appendChild(backdrop)
    modalEl = backdrop
  }

  function positionButton() {
    if (!sparkBtn || !activeEl || !activeEl.isConnected) {
      if (sparkBtn) sparkBtn.style.display = 'none'
      return
    }
    const rect = activeEl.getBoundingClientRect()
    if (rect.width < 80 || rect.height < 24 || rect.bottom < 0 || rect.top > window.innerHeight) {
      sparkBtn.style.display = 'none'
      return
    }
    sparkBtn.style.display = 'flex'
    sparkBtn.style.left = `${Math.max(8, Math.min(window.innerWidth - 36, rect.right - 34))}px`
    sparkBtn.style.top = `${Math.max(8, Math.min(window.innerHeight - 36, rect.bottom - 34))}px`
  }

  function attachToComposer() {
    if (!adapterMod) return
    const found = adapterMod.findComposer(document, location.hostname, location.pathname)
    if (!found) {
      activeEl = null
      if (sparkBtn) sparkBtn.style.display = 'none'
      return
    }
    ensureUi()
    if (activeEl !== found.element) {
      activeEl = found.element
      activeAdapterName = found.adapter.name
      sparkBtn.title = `Prompt Spark（${activeAdapterName}）：润色当前提示词`
      if (resizeObserver) resizeObserver.disconnect()
      resizeObserver = new ResizeObserver(positionButton)
      resizeObserver.observe(activeEl)
    }
    positionButton()
  }

  async function onSparkClick() {
    if (!adapterMod) return
    if (busy) {
      showToast('正在润色中，请稍候', 'warning')
      return
    }
    const targetEl = activeEl
    if (!targetEl || !targetEl.isConnected) {
      showToast('未检测到可用的聊天输入框', 'warning')
      return
    }
    const originalUrl = location.href
    const originalText = adapterMod.readComposerText(targetEl)
    if (!originalText.trim()) {
      showToast('请先在聊天框输入要润色的提示词', 'warning')
      return
    }
    busy = true
    sparkBtn.dataset.busy = 'true'
    showToast('正在润色…')
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'prompt-spark:polish',
        text: originalText
      })
      if (!response?.ok) {
        showToast(`润色失败：${response?.error || '请检查扩展设置'}`, 'error')
        return
      }
      const nextText = String(response.text || '').trim()
      if (!nextText) {
        showToast('模型未返回有效文本', 'warning')
        return
      }
      if (nextText === originalText.trim()) {
        showToast('润色结果与原文一致，无需填回')
        return
      }
      if (location.href !== originalUrl || !targetEl.isConnected || adapterMod.readComposerText(targetEl) !== originalText) {
        showToast('页面或草稿已变化，未填回', 'warning')
        return
      }
      showPreview(nextText, {
        adapterName: activeAdapterName,
        model: response.model,
        modeLabel: response.modeLabel,
        warning: response.warning
      }, () => {
        if (location.href !== originalUrl || !targetEl.isConnected || adapterMod.readComposerText(targetEl) !== originalText) {
          showToast('页面或草稿已变化，未填回', 'warning')
          return
        }
        const ok = adapterMod.writeComposerText(targetEl, nextText)
        if (!ok) {
          showToast('自动填回失败，请使用“仅复制”', 'error')
        }
      })
    } catch (err) {
      showToast(`润色失败：${err?.message || '扩展通信异常'}`, 'error')
    } finally {
      busy = false
      sparkBtn.dataset.busy = 'false'
    }
  }

  let scheduled = false
  function scheduleAttach() {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      attachToComposer()
    })
  }

  async function init() {
    adapterMod = await import(chrome.runtime.getURL('adapters.mjs'))
    attachToComposer()
    const mo = new MutationObserver(scheduleAttach)
    mo.observe(document.documentElement, { childList: true, subtree: true })
    window.addEventListener('resize', positionButton, { passive: true })
    window.addEventListener('scroll', positionButton, { passive: true })
    document.addEventListener('focusin', scheduleAttach, { passive: true })
  }

  init().catch(() => {})
})()
