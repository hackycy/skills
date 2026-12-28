const appEl = document.getElementById('app')
const toastsEl = document.getElementById('toasts')
const token = location.hash.slice(1)
history.replaceState(null, '', '/')

const LEGAL_TEXT = '首次保存时按需生成本机密钥，之后无需解锁。配置和本机密钥分开存放。同时读取两份文件即可解密 API Key，请分开保管备份。'

const ICONS = {
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  'circle-alert': '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  'lock-keyhole': '<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
}

function ic(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
}

const darkMq = window.matchMedia('(prefers-color-scheme: dark)')
const THEME_COOKIE = 'gpt-image-gen-theme'
let themePref = null
try {
  const match = document.cookie.match(/(?:^|;\s*)gpt-image-gen-theme=(light|dark)/)
  if (match) themePref = match[1]
} catch (error) {}

function isDark() {
  return themePref ? themePref === 'dark' : darkMq.matches
}

function syncTheme() {
  document.documentElement.classList.toggle('dark', isDark())
}

function themeToggleLabel() {
  return isDark() ? '切换到浅色外观' : '切换到深色外观'
}

function refreshThemeButton() {
  const button = appEl.querySelector('[data-act="toggle-theme"]')
  if (!button) return
  button.innerHTML = ic(isDark() ? 'sun' : 'moon')
  button.setAttribute('aria-label', themeToggleLabel())
  button.setAttribute('title', themeToggleLabel())
}

function toggleTheme(button) {
  themePref = isDark() ? 'light' : 'dark'
  try {
    document.cookie = `${THEME_COOKIE}=${themePref}; path=/; max-age=31536000; SameSite=Strict`
  } catch (error) {}
  syncTheme()
  refreshThemeButton()
  if (button) button.focus()
}

syncTheme()
if (darkMq.addEventListener) {
  darkMq.addEventListener('change', () => {
    if (themePref) return
    syncTheme()
    refreshThemeButton()
  })
}

let data = null
let view = 'loading'
let selectedId = null
let editing = null
let isFirst = false
let activateChoice = false
let confirmState = null
let pendingFocus = null
let busy = false

/* ---------- helpers ---------- */

function isBlocked(listing = data) {
  return listing.master_key_status === 'missing' || listing.master_key_status === 'invalid'
}

function isActive(profile) {
  return !isBlocked() && profile.id === data.active_profile_id && profile.key_valid
}

function keyHintFor(profile, rawUrl) {
  const url = String(rawUrl || '').trim().replace(/\/+$/, '')
  const unchanged = Boolean(profile) && profile.base_url === url
  if (!profile) return { text: '仅向上方地址发送密钥，请确认该服务可信。', danger: false, required: true }
  if (!unchanged) return { text: '服务地址已更改，请重新输入 API Key。', danger: false, required: true }
  if (profile.key_valid) return { text: '留空保留原 API Key，填写新值可替换。', danger: false, required: false }
  return { text: '请核对服务地址后重新填写 API Key。', danger: true, required: true }
}

function activateLocked() {
  return Boolean(isFirst || (editing && data.active_profile_id === editing.id))
}

function activateHint() {
  if (isFirst) return '首个配置保存后会自动启用。'
  if (editing && data.active_profile_id === editing.id) return '这是当前正在使用的服务，保持不变。'
  return '保存后立即设为当前启用的服务。'
}

/* ---------- api ---------- */

async function api(path, method = 'GET', body = {}) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'X-Session-Token': token, 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error)
  return payload
}

async function run(action) {
  if (busy) return
  busy = true
  try {
    await action()
  }
  catch (error) {
    toast(error instanceof TypeError
      ? '无法连接本地服务。请重新打开配置页面。'
      : error.message, 'danger')
  }
  finally {
    busy = false
  }
}

/* ---------- toast ---------- */

function toast(message, kind = 'success') {
  const iconName = kind === 'success' ? 'circle-check' : kind === 'warning' ? 'triangle-alert' : 'circle-alert'
  const el = document.createElement('div')
  el.className = `toast toast-${kind}`
  el.setAttribute('role', kind === 'danger' ? 'alert' : 'status')
  el.innerHTML = `${ic(iconName)}<div class="toast-msg">${esc(message)}</div><button type="button" class="btn btn-ghost btn-sm btn-icon toast-close" aria-label="关闭通知">${ic('x')}</button>`
  const remove = () => {
    if (!el.isConnected) return
    el.classList.add('leaving')
    setTimeout(() => el.remove(), 200)
  }
  el.querySelector('.toast-close').addEventListener('click', remove)
  toastsEl.append(el)
  while (toastsEl.children.length > 3) toastsEl.firstElementChild.remove()
  setTimeout(remove, kind === 'danger' ? 7000 : 5200)
}

/* ---------- shared snippets ---------- */

function keyStatusHtml(profile) {
  if (isBlocked()) return `<span class="status status-muted">${ic('lock-keyhole')}等待恢复本机密钥</span>`
  if (profile.key_valid) return `<span class="status">${ic('circle-check')}API Key 已设置</span>`
  return `<span class="status status-danger">${ic('circle-alert')}请重新填写 API Key</span>`
}

function recoveryAlertHtml() {
  const missing = data.master_key_status === 'missing'
  const title = missing ? '找不到本机密钥' : '无法使用本机密钥'
  const help = missing
    ? '请先从备份还原原密钥，再点「重新检查」。没有备份时可重建密钥，之后需要逐项重新填写 API Key。'
    : '请检查密钥文件和目录权限，并确认密钥与配置匹配。必要时先备份并移走异常文件，再点「重新检查」。'
  return `<div class="alert alert-destructive" role="alert">
    ${ic('triangle-alert')}
    <div class="alert-body">
      <div class="alert-title">${title}</div>
      <div class="alert-desc"><p>${help}</p></div>
      <div class="alert-actions">
        <button type="button" class="btn btn-default btn-sm" data-act="recheck">${ic('refresh')}重新检查</button>
        ${missing ? `<button type="button" class="btn btn-outline-danger btn-sm" data-act="ask-rebuild">${ic('rotate-ccw')}重建本机密钥</button>` : ''}
      </div>
    </div>
  </div>`
}

function noActiveAlertHtml() {
  return `<div class="alert" role="status">
    ${ic('info')}
    <div class="alert-body">
      <div class="alert-title">当前没有启用的服务</div>
      <div class="alert-desc"><p>请选择一项配置并启用，新任务将使用该服务。</p></div>
    </div>
  </div>`
}

function emptyInner(withAction) {
  return `<div class="empty-ring">${ic('image', 'ic-20')}</div>
    <div class="empty-title">尚未添加服务</div>
    <p class="empty-desc">添加一个图片生成服务，设置默认模型后即可开始生成。</p>
    ${withAction ? `<button type="button" class="btn btn-default" data-act="add">${ic('plus')}新增配置</button>` : ''}`
}

function doneInner() {
  return `<div class="done">
    <div class="done-icon">${ic('check', 'ic-24')}</div>
    <h1 class="done-title">配置会话已结束</h1>
    <p class="done-desc">可以关闭此页面。已保存的更改不受影响，本地配置服务已停止。</p>
  </div>`
}

function confirmHtml() {
  if (!confirmState) return ''
  let title, desc, okLabel
  if (confirmState.type === 'delete') {
    const profile = data.profiles.find(p => p.id === confirmState.id)
    if (!profile) return ''
    title = '确定删除此配置？'
    desc = `将删除「${esc(profile.name)}」及其 API Key，此操作无法撤销。` + (isActive(profile) ? ' 删除后需要重新选择服务。' : '')
    okLabel = '删除'
  } else {
    title = '确定重建本机密钥？'
    desc = '新密钥无法解密原有 API Key。服务信息和原密文会保留，直到你逐项重新填写。'
    okLabel = '重建本机密钥'
  }
  return `<div class="overlay" data-act="confirm-cancel"></div>
  <div class="dialog alert-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ad-title" aria-describedby="ad-desc">
    <h2 class="dialog-title" id="ad-title">${title}</h2>
    <p class="dialog-desc" id="ad-desc">${desc}</p>
    <div class="dialog-foot">
      <button type="button" class="btn btn-outline" data-act="confirm-cancel">取消</button>
      <button type="button" class="btn btn-destructive" data-act="confirm-ok">${okLabel}</button>
    </div>
  </div>`
}

/* ---------- rendering ---------- */

function sidebarHtml(blocked) {
  const profiles = data.profiles
  const nav = profiles.map(profile => {
    const active = isActive(profile)
    const selected = profile.id === selectedId
    return `<li><button type="button" class="vb-nav-item${selected ? ' is-selected' : ''}" data-act="select" data-id="${profile.id}"${selected ? ' aria-current="true"' : ''}>
      <span class="vb-nav-ic">${blocked ? ic('lock-keyhole', 'ic-14') : ic('server', 'ic-14')}</span>
      <span class="vb-nav-text"><span class="vb-nav-name">${esc(profile.name)}</span><span class="vb-nav-sub mono">${esc(profile.model)}</span></span>
      ${active ? '<span class="vb-nav-badge">使用中</span>' : (!blocked && !profile.key_valid ? '<span class="vb-dot vb-dot-danger" title="API Key 需重新填写"></span>' : '')}
    </button></li>`
  }).join('')
  return `<aside class="vb-sidebar">
    <div class="vb-brand">
      <span class="brand-mark">${ic('image', 'ic-18')}</span>
      <div>
        <div class="vb-brand-name">GPT Image Gen</div>
        <div class="vb-brand-sub">本地配置</div>
      </div>
    </div>
    <div class="vb-add">${blocked ? '' : `<button type="button" class="btn btn-default vb-full" data-act="add">${ic('plus')}新增配置</button>`}</div>
    <nav class="vb-nav" aria-label="服务配置">
      <div class="vb-nav-label"><span>服务配置</span><span class="vb-count">${profiles.length}</span></div>
      ${nav ? `<ul class="vb-nav-list">${nav}</ul>` : '<p class="vb-nav-empty">尚未添加服务。</p>'}
    </nav>
    <div class="vb-sidebar-foot">
      <p class="vb-foot-note">更改即时保存，完成后将关闭本地服务。</p>
      <div class="vb-foot-actions">
        <button type="button" class="btn btn-outline btn-icon" data-act="toggle-theme" aria-label="${themeToggleLabel()}" title="${themeToggleLabel()}">${ic(isDark() ? 'sun' : 'moon')}</button>
        <button type="button" class="btn btn-default" data-act="finish">${ic('check')}完成配置</button>
      </div>
    </div>
  </aside>`
}

function detailHtml(selected, blocked) {
  const active = isActive(selected)
  let actions = ''
  if (!blocked) {
    if (!active && selected.key_valid) actions += `<button type="button" class="btn btn-default btn-sm" data-act="activate" data-id="${selected.id}">${ic('zap')}启用</button>`
    if (!active && !selected.key_valid) actions += `<button type="button" class="btn btn-default btn-sm" data-act="edit" data-id="${selected.id}">${ic('pencil')}编辑</button>`
    else actions += `<button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="${selected.id}">${ic('pencil')}编辑</button>`
    actions += `<button type="button" class="btn btn-outline-danger btn-sm" data-act="ask-delete" data-id="${selected.id}">${ic('trash')}删除</button>`
  }
  const sub = active ? '新任务将使用此服务与默认模型。' : (blocked ? '本机密钥恢复后才能启用或编辑此服务。' : '此服务尚未启用。')
  return `<div class="vb-detail-head">
      <div>
        <div class="vb-detail-title"><h1 class="vb-h1">${esc(selected.name)}</h1>${active ? '<span class="badge badge-default">使用中</span>' : ''}</div>
        <p class="vb-sub">${sub}</p>
      </div>
      ${actions ? `<div class="vb-detail-actions">${actions}</div>` : ''}
    </div>
    <div class="card vb-card">
      <div class="vb-card-head">
        <h2 class="vb-card-title">连接信息</h2>
        <p class="vb-card-desc">此配置保存的服务地址、默认模型与凭据状态。</p>
      </div>
      <dl class="vb-dl">
        <div class="vb-dl-row"><dt>Base URL</dt><dd class="mono vb-url">${esc(selected.base_url)}</dd></div>
        <div class="vb-dl-row"><dt>默认模型</dt><dd><span class="badge badge-outline mono">${esc(selected.model)}</span></dd></div>
        <div class="vb-dl-row"><dt>API Key</dt><dd>${keyStatusHtml(selected)}</dd></div>
        <div class="vb-dl-row"><dt>启用状态</dt><dd>${blocked ? '等待恢复本机密钥' : (active ? '已启用，新任务将使用此服务' : '未启用')}</dd></div>
      </dl>
    </div>`
}

function listHtml(selected, blocked) {
  if (!data.profiles.length) {
    return `<div class="empty vb-empty">${emptyInner(!blocked)}</div>`
  }
  if (!selected) return ''
  return detailHtml(selected, blocked)
}

function editorHtml() {
  const profile = editing
  const name = profile ? profile.name : (isFirst ? 'OpenAI 官方' : '')
  const url = profile ? profile.base_url : 'https://api.openai.com/v1'
  const model = profile ? profile.model : 'gpt-image-2'
  const hint = keyHintFor(profile, url)
  const locked = activateLocked()
  return `<button type="button" class="btn btn-ghost btn-sm vb-back" data-act="cancel">${ic('arrow-left')}${profile ? '返回详情' : '返回服务列表'}</button>
    <div>
      <h1 class="vb-h1">${profile ? '编辑配置' : '新增配置'}</h1>
      <p class="vb-sub">连接可信的图片生成服务，设置默认使用的模型。</p>
    </div>
    <form class="card vb-form" data-form="profile" autocomplete="off">
      <div class="vb-form-rows">
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-name">配置名称</label><p class="field-hint">用于在列表中区分不同的服务。</p></div>
          <div class="vb-form-ctl"><input class="input" id="f-name" name="name" value="${esc(name)}" required maxlength="100" placeholder="例如，工作账户"></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-url">Base URL</label><p class="field-hint">填写 API 根地址，保留服务商要求的版本路径。</p></div>
          <div class="vb-form-ctl"><input class="input" id="f-url" name="url" type="url" value="${esc(url)}" required placeholder="https://api.openai.com/v1" spellcheck="false"></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-key">API Key</label><p class="field-hint${hint.danger ? ' hint-danger' : ''}" data-hint="key">${esc(hint.text)}</p></div>
          <div class="vb-form-ctl"><div class="input-group">
            <input class="input" id="f-key" name="key" type="password" autocomplete="new-password" spellcheck="false"${hint.required ? ' required' : ''}>
            <button type="button" class="btn btn-ghost btn-sm btn-icon input-eye" data-act="toggle-key" aria-label="显示 API Key">${ic('eye')}</button>
          </div></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-model">默认模型</label><p class="field-hint">需以 gpt-image- 开头，例如 gpt-image-2。</p></div>
          <div class="vb-form-ctl">
            <input class="input" id="f-model" name="model" value="${esc(model)}" required pattern="gpt-image-.+" placeholder="gpt-image-2" spellcheck="false" list="model-options">
            <datalist id="model-options">
              <option value="gpt-image-2"></option><option value="gpt-image-1.5"></option>
              <option value="gpt-image-1"></option><option value="gpt-image-1-mini"></option>
            </datalist>
          </div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" id="activate-label">保存后启用</label><p class="field-hint">${activateHint()}</p></div>
          <div class="vb-form-ctl"><button type="button" class="switch" role="switch" aria-checked="${activateChoice}" aria-labelledby="activate-label" data-act="toggle-activate"${locked ? ' disabled' : ''}></button></div>
        </div>
      </div>
      <div class="vb-form-foot">
        <button type="button" class="btn btn-ghost" data-act="cancel">取消</button>
        <button type="submit" class="btn btn-default">保存配置</button>
      </div>
    </form>`
}

function crumbsHtml(current) {
  return `<div class="vb-crumbs"><span class="muted">服务配置</span>${current ? `${ic('chevron-right', 'ic-14')}<span class="vb-crumb-cur">${esc(current)}</span>` : ''}</div>`
}

function shellHtml() {
  const blocked = isBlocked()
  const selected = data.profiles.find(p => p.id === selectedId) || null
  const crumb = view === 'editor' ? (editing ? '编辑配置' : '新增配置') : (selected ? selected.name : null)
  const alerts = []
  if (blocked) alerts.push(recoveryAlertHtml())
  if (!blocked && !data.active_profile_id && data.profiles.length) alerts.push(noActiveAlertHtml())
  return `<div class="vb">
    ${sidebarHtml(blocked)}
    <main class="vb-main">
      <div class="vb-topbar"><div class="vb-topbar-inner">${crumbsHtml(crumb)}</div></div>
      <div class="vb-content">
        ${alerts.length ? `<div class="alerts">${alerts.join('')}</div>` : ''}
        ${view === 'editor' ? editorHtml() : listHtml(selected, blocked)}
        <p class="vb-legal">${LEGAL_TEXT}</p>
      </div>
    </main>
    ${confirmHtml()}
  </div>`
}

function render() {
  if (view === 'loading') {
    appEl.innerHTML = '<div class="vb-loading">正在加载配置…</div>'
    return
  }
  if (view === 'done') {
    appEl.innerHTML = `<div class="vb-done">${doneInner()}</div>`
    return
  }
  appEl.innerHTML = shellHtml()
  if (view === 'editor') updateHint()
  if (pendingFocus === 'name') {
    const input = appEl.querySelector('input[name="name"]')
    if (input) input.focus({ preventScroll: true })
  } else if (pendingFocus === 'confirm-cancel') {
    const button = appEl.querySelector('.alert-dialog [data-act="confirm-cancel"]')
    if (button) button.focus()
  }
  pendingFocus = null
}

function updateHint() {
  const form = appEl.querySelector('form[data-form="profile"]')
  if (!form) return
  const urlInput = form.querySelector('input[name="url"]')
  const keyInput = form.querySelector('input[name="key"]')
  const hint = form.querySelector('[data-hint="key"]')
  if (!urlInput || !keyInput || !hint) return
  const info = keyHintFor(editing, urlInput.value)
  keyInput.required = info.required
  hint.textContent = info.text
  hint.classList.toggle('hint-danger', info.danger)
}

/* ---------- state transitions ---------- */

function showList(nextData, options = {}) {
  const { message = '', tone = 'success', selectId } = options
  data = nextData
  view = 'list'
  editing = null
  isFirst = false
  confirmState = null
  if (selectId !== undefined) selectedId = selectId
  const profiles = data.profiles
  if (!selectedId || !profiles.some(p => p.id === selectedId)) {
    const fallback = profiles.find(p => p.id === data.active_profile_id) || profiles[0]
    selectedId = fallback ? fallback.id : null
  }
  if (message) toast(message, tone)
  render()
}

function startEdit(profile) {
  editing = profile || null
  if (editing) selectedId = editing.id
  isFirst = data.profiles.length === 0
  activateChoice = Boolean(isFirst || (editing && data.active_profile_id === editing.id))
  view = 'editor'
  confirmState = null
  pendingFocus = 'name'
  render()
}

function selectProfile(id) {
  if (!data.profiles.some(p => p.id === id)) return
  selectedId = id
  if (view === 'editor') {
    view = 'list'
    editing = null
    isFirst = false
  }
  render()
}

function cancelEdit() {
  if (view !== 'editor') return
  view = 'list'
  editing = null
  isFirst = false
  render()
}

function saveProfile(form) {
  const formData = new FormData(form)
  const payload = {
    name: String(formData.get('name') ?? ''),
    base_url: String(formData.get('url') ?? ''),
    api_key: String(formData.get('key') ?? ''),
    model: String(formData.get('model') ?? ''),
    activate: activateChoice,
  }
  const target = editing
  run(async () => {
    const next = await api(target ? 'profiles/' + target.id : 'profiles', target ? 'PUT' : 'POST', payload)
    let nextSelected = target ? target.id : undefined
    if (!target) {
      const match = next.profiles.find(p => p.name.toLowerCase() === payload.name.trim().toLowerCase())
      nextSelected = match ? match.id : null
    }
    showList(next, { message: '配置已保存。', selectId: nextSelected })
  })
}

function activateProfile(id) {
  run(async () => {
    showList(await api('profiles/' + id + '/activate', 'POST'), { message: '已切换服务。', selectId: id })
  })
}

function recheck() {
  run(async () => {
    showList(await api('profiles'), { message: '已重新检查。' })
  })
}

function confirmOk() {
  const pending = confirmState
  if (!pending) return
  confirmState = null
  render()
  if (pending.type === 'delete') {
    run(async () => {
      showList(await api('profiles/' + pending.id, 'DELETE'), { message: '已删除配置。' })
    })
  } else if (pending.type === 'rebuild') {
    run(async () => {
      showList(await api('master-key/rebuild', 'POST', { confirm: true }), {
        message: '已重建本机密钥。请编辑需要使用的服务，重新填写 API Key。',
        tone: 'warning',
      })
    })
  }
}

function finishSession() {
  run(async () => {
    await api('finish', 'POST')
    data = null
    view = 'done'
    confirmState = null
    render()
  })
}

function toggleKey(button) {
  const group = button.closest('.input-group')
  const input = group && group.querySelector('input')
  if (!input) return
  const show = input.type === 'password'
  input.type = show ? 'text' : 'password'
  button.innerHTML = ic(show ? 'eye-off' : 'eye')
  button.setAttribute('aria-label', show ? '隐藏 API Key' : '显示 API Key')
}

/* ---------- events ---------- */

appEl.addEventListener('click', event => {
  const el = event.target.closest('[data-act]')
  if (!el || !appEl.contains(el)) return
  const act = el.dataset.act
  if (act === 'add') return startEdit(null)
  if (act === 'select') return selectProfile(el.dataset.id)
  if (act === 'edit') {
    const profile = data.profiles.find(p => p.id === el.dataset.id)
    if (profile) startEdit(profile)
    return
  }
  if (act === 'activate') return activateProfile(el.dataset.id)
  if (act === 'ask-delete') {
    confirmState = { type: 'delete', id: el.dataset.id }
    pendingFocus = 'confirm-cancel'
    return render()
  }
  if (act === 'ask-rebuild') {
    confirmState = { type: 'rebuild' }
    pendingFocus = 'confirm-cancel'
    return render()
  }
  if (act === 'recheck') return recheck()
  if (act === 'cancel') return cancelEdit()
  if (act === 'finish') return finishSession()
  if (act === 'confirm-cancel') {
    confirmState = null
    return render()
  }
  if (act === 'confirm-ok') return confirmOk()
  if (act === 'toggle-activate') {
    if (el.disabled) return
    activateChoice = !activateChoice
    el.setAttribute('aria-checked', String(activateChoice))
    return
  }
  if (act === 'toggle-key') return toggleKey(el)
  if (act === 'toggle-theme') return toggleTheme(el)
})

appEl.addEventListener('input', event => {
  if (event.target.name === 'url' && view === 'editor') updateHint()
})

appEl.addEventListener('submit', event => {
  const form = event.target.closest('form[data-form="profile"]')
  if (!form) return
  event.preventDefault()
  saveProfile(form)
})

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && confirmState) {
    confirmState = null
    render()
  }
})

/* ---------- boot ---------- */

run(async () => {
  const initial = await api('profiles')
  data = initial
  if (!initial.profiles.length && !isBlocked(initial)) startEdit(null)
  else showList(initial)
})
