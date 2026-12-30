const appEl = document.getElementById('app')
const toastsEl = document.getElementById('toasts')
const token = location.hash.slice(1)
history.replaceState(null, '', '/')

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

let language = /^zh(?:-|$)/i.test(navigator.language) ? 'zh' : 'en'
try {
  const match = document.cookie.match(/(?:^|;\s*)gpt-image-gen-language=(en|zh)(?:;|$)/)
  if (match) language = match[1]
} catch (error) {}

function t(key) {
  return messages[key][language === 'zh' ? 1 : 0]
}

function languageButton() {
  return `<button type="button" class="btn btn-outline btn-sm language" data-act="language" aria-label="${t('switchLanguage')}" title="${t('switchLanguage')}"><span lang="${language === 'zh' ? 'en' : 'zh-CN'}">${t('languageName')}</span></button>`
}

function switchLanguage() {
  language = language === 'zh' ? 'en' : 'zh'
  try {
    document.cookie = `gpt-image-gen-language=${language}; path=/; max-age=31536000; SameSite=Strict`
  } catch (error) {}

  // Reuse the inputs so a draft key never becomes part of the rendered HTML.
  const inputs = appEl.querySelectorAll('form input')
  render()
  for (const input of inputs) {
    const next = document.getElementById(input.id)
    input.placeholder = next.placeholder
    input.setCustomValidity('')
    next.replaceWith(input)
  }
  if (view === 'editor') {
    updateHint()
    updateKeyButton(appEl.querySelector('[data-act="toggle-key"]'))
  }
  for (const refresh of toastUpdates.values()) refresh()
  appEl.querySelector('[data-act="language"]').focus({ preventScroll: true })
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
  return isDark() ? t('lightTheme') : t('darkTheme')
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
let loadError = null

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
  if (!profile) return { text: t('keyHint'), danger: false, required: true }
  if (!unchanged) return { text: t('changedUrl'), danger: false, required: true }
  if (profile.key_valid) return { text: t('keepKey'), danger: false, required: false }
  return { text: t('replaceKey'), danger: true, required: true }
}

function activateLocked() {
  return Boolean(isFirst || (editing && data.active_profile_id === editing.id))
}

function activateHint() {
  if (isFirst) return t('firstHint')
  if (editing && data.active_profile_id === editing.id) return t('alreadyActive')
  return t('onSaveHint')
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
  if (!response.ok) {
    const error = new Error(payload.error)
    error.code = payload.code
    throw error
  }
  return payload
}

async function run(action) {
  if (busy) return
  busy = true
  try {
    await action()
  }
  catch (error) {
    if (view === 'loading') {
      loadError = error
      view = 'error'
      render()
    } else {
      toast(error, 'danger')
    }
  }
  finally {
    busy = false
  }
}

/* ---------- toast ---------- */

function errorText(error) {
  if (!error.code) return t('connectionError')
  return language === 'zh' ? chineseErrors[error.code] || error.message : error.message
}

const toastUpdates = new Map()

function toast(message, kind = 'success') {
  const iconName = kind === 'success' ? 'circle-check' : kind === 'warning' ? 'triangle-alert' : 'circle-alert'
  const el = document.createElement('div')
  el.className = `toast toast-${kind}`
  el.setAttribute('role', kind === 'danger' ? 'alert' : 'status')
  el.innerHTML = `${ic(iconName)}<div class="toast-msg"></div><button type="button" class="btn btn-ghost btn-sm btn-icon toast-close">${ic('x')}</button>`
  const refresh = () => {
    el.querySelector('.toast-msg').textContent = kind === 'danger' ? errorText(message) : t(message)
    el.querySelector('.toast-close').setAttribute('aria-label', t('closeNotice'))
  }
  refresh()
  toastUpdates.set(el, refresh)
  const remove = () => {
    toastUpdates.delete(el)
    if (!el.isConnected) return
    el.classList.add('leaving')
    setTimeout(() => el.remove(), 200)
  }
  el.querySelector('.toast-close').addEventListener('click', remove)
  toastsEl.append(el)
  while (toastsEl.children.length > 3) {
    toastUpdates.delete(toastsEl.firstElementChild)
    toastsEl.firstElementChild.remove()
  }
  setTimeout(remove, kind === 'danger' ? 7000 : 5200)
}

/* ---------- shared snippets ---------- */

function keyStatusHtml(profile) {
  if (isBlocked()) return `<span class="status status-muted">${ic('lock-keyhole')}${t('locked')}</span>`
  if (profile.key_valid) return `<span class="status">${ic('circle-check')}${t('keySet')}</span>`
  return `<span class="status status-danger">${ic('circle-alert')}${t('keyNeeded')}</span>`
}

function recoveryAlertHtml() {
  const missing = data.master_key_status === 'missing'
  const title = missing ? t('missingTitle') : t('invalidTitle')
  const help = missing
    ? t('missingHint')
    : t('invalidHint')
  return `<div class="alert alert-destructive" role="alert">
    ${ic('triangle-alert')}
    <div class="alert-body">
      <div class="alert-title">${title}</div>
      <div class="alert-desc"><p>${help}</p></div>
      <div class="alert-actions">
        <button type="button" class="btn btn-default btn-sm" data-act="recheck">${ic('refresh')}${t('checkAgain')}</button>
        ${missing ? `<button type="button" class="btn btn-outline-danger btn-sm" data-act="ask-rebuild">${ic('rotate-ccw')}${t('rebuild')}</button>` : ''}
      </div>
    </div>
  </div>`
}

function noActiveAlertHtml() {
  return `<div class="alert" role="status">
    ${ic('info')}
    <div class="alert-body">
      <div class="alert-title">${t('noActive')}</div>
      <div class="alert-desc"><p>${t('noActiveHint')}</p></div>
    </div>
  </div>`
}

function emptyInner(withAction) {
  return `<div class="empty-ring">${ic('image', 'ic-20')}</div>
    <div class="empty-title">${t('noProfiles')}</div>
    <p class="empty-desc">${t('emptyHint')}</p>
    ${withAction ? `<button type="button" class="btn btn-default" data-act="add">${ic('plus')}${t('addProfile')}</button>` : ''}`
}

function doneInner() {
  return `<div class="done">
    <div class="done-icon">${ic('check', 'ic-24')}</div>
    <h1 class="done-title">${t('finished')}</h1>
    <p class="done-desc">${t('finishedHint')}</p>
    ${languageButton()}
  </div>`
}

function confirmHtml() {
  if (!confirmState) return ''
  let title, desc, okLabel
  if (confirmState.type === 'delete') {
    const profile = data.profiles.find(p => p.id === confirmState.id)
    if (!profile) return ''
    title = t('deleteTitle')
    desc = esc(t('deleteHint').replace('{name}', () => profile.name)) + (isActive(profile) ? t('deleteActive') : '')
    okLabel = t('remove')
  } else {
    title = t('rebuildTitle')
    desc = t('rebuildHint')
    okLabel = t('rebuild')
  }
  return `<div class="overlay" data-act="confirm-cancel"></div>
  <div class="dialog alert-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ad-title" aria-describedby="ad-desc">
    <h2 class="dialog-title" id="ad-title">${title}</h2>
    <p class="dialog-desc" id="ad-desc">${desc}</p>
    <div class="dialog-foot">
      <button type="button" class="btn btn-outline" data-act="confirm-cancel">${t('cancel')}</button>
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
      ${active ? `<span class="vb-nav-badge">${t('active')}</span>` : (!blocked && !profile.key_valid ? `<span class="vb-dot vb-dot-danger" title="${t('keyNeeded')}"></span>` : '')}
    </button></li>`
  }).join('')
  return `<aside class="vb-sidebar">
    <div class="vb-brand">
      <span class="brand-mark">${ic('image', 'ic-18')}</span>
      <div>
        <div class="vb-brand-name">GPT Image Gen</div>
        <div class="vb-brand-sub">${t('settings')}</div>
      </div>
      ${languageButton()}
    </div>
    <div class="vb-add">${blocked ? '' : `<button type="button" class="btn btn-default vb-full" data-act="add">${ic('plus')}${t('addProfile')}</button>`}</div>
    <nav class="vb-nav" aria-label="${t('title')}">
      <div class="vb-nav-label"><span>${t('title')}</span><span class="vb-count">${profiles.length}</span></div>
      ${nav ? `<ul class="vb-nav-list">${nav}</ul>` : `<p class="vb-nav-empty">${t('noProfiles')}</p>`}
    </nav>
    <div class="vb-sidebar-foot">
      <p class="vb-foot-note">${t('finishHint')}</p>
      <div class="vb-foot-actions">
        <button type="button" class="btn btn-outline btn-icon" data-act="toggle-theme" aria-label="${themeToggleLabel()}" title="${themeToggleLabel()}">${ic(isDark() ? 'sun' : 'moon')}</button>
        <button type="button" class="btn btn-default" data-act="finish">${ic('check')}${t('finish')}</button>
      </div>
    </div>
  </aside>`
}

function detailHtml(selected, blocked) {
  const active = isActive(selected)
  let actions = ''
  if (!blocked) {
    if (!active && selected.key_valid) actions += `<button type="button" class="btn btn-default btn-sm" data-act="activate" data-id="${selected.id}">${ic('zap')}${t('activate')}</button>`
    if (!active && !selected.key_valid) actions += `<button type="button" class="btn btn-default btn-sm" data-act="edit" data-id="${selected.id}">${ic('pencil')}${t('edit')}</button>`
    else actions += `<button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="${selected.id}">${ic('pencil')}${t('edit')}</button>`
    actions += `<button type="button" class="btn btn-outline-danger btn-sm" data-act="ask-delete" data-id="${selected.id}">${ic('trash')}${t('remove')}</button>`
  }
  const sub = active ? t('activeHint') : (blocked ? t('lockedHint') : t('inactiveHint'))
  return `<div class="vb-detail-head">
      <div>
        <div class="vb-detail-title"><h1 class="vb-h1">${esc(selected.name)}</h1>${active ? `<span class="badge badge-default">${t('active')}</span>` : ''}</div>
        <p class="vb-sub">${sub}</p>
      </div>
      ${actions ? `<div class="vb-detail-actions">${actions}</div>` : ''}
    </div>
    <div class="card vb-card">
      <div class="vb-card-head">
        <h2 class="vb-card-title">${t('connection')}</h2>
        <p class="vb-card-desc">${t('connectionHint')}</p>
      </div>
      <dl class="vb-dl">
        <div class="vb-dl-row"><dt>${t('url')}</dt><dd class="mono vb-url">${esc(selected.base_url)}</dd></div>
        <div class="vb-dl-row"><dt>${t('model')}</dt><dd><span class="badge badge-outline mono">${esc(selected.model)}</span></dd></div>
        <div class="vb-dl-row"><dt>${t('apiKey')}</dt><dd>${keyStatusHtml(selected)}</dd></div>
        <div class="vb-dl-row"><dt>${t('status')}</dt><dd>${blocked ? t('locked') : (active ? t('active') : t('inactive'))}</dd></div>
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
  const name = profile ? profile.name : (isFirst ? 'OpenAI' : '')
  const url = profile ? profile.base_url : 'https://api.openai.com/v1'
  const model = profile ? profile.model : 'gpt-image-2'
  const hint = keyHintFor(profile, url)
  const locked = activateLocked()
  return `<button type="button" class="btn btn-ghost btn-sm vb-back" data-act="cancel">${ic('arrow-left')}${profile ? t('backToDetails') : t('backToList')}</button>
    <div>
      <h1 class="vb-h1">${profile ? t('editProfile') : t('addProfile')}</h1>
      <p class="vb-sub">${t('editorHint')}</p>
    </div>
    <form class="card vb-form" data-form="profile" autocomplete="off">
      <div class="vb-form-rows">
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-name">${t('name')}</label><p class="field-hint">${t('nameHint')}</p></div>
          <div class="vb-form-ctl"><input class="input" id="f-name" name="name" value="${esc(name)}" required maxlength="100" placeholder="${t('nameExample')}"></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-url">${t('url')}</label><p class="field-hint">${t('urlHint')}</p></div>
          <div class="vb-form-ctl"><input class="input" id="f-url" name="url" type="url" value="${esc(url)}" required placeholder="https://api.openai.com/v1" spellcheck="false"></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-key">${t('apiKey')}</label><p class="field-hint${hint.danger ? ' hint-danger' : ''}" data-hint="key">${esc(hint.text)}</p></div>
          <div class="vb-form-ctl"><div class="input-group">
            <input class="input" id="f-key" name="key" type="password" autocomplete="new-password" spellcheck="false"${hint.required ? ' required' : ''}>
            <button type="button" class="btn btn-ghost btn-sm btn-icon input-eye" data-act="toggle-key" aria-label="${t('showKey')}">${ic('eye')}</button>
          </div></div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" for="f-model">${t('model')}</label><p class="field-hint">${t('modelHint')}</p></div>
          <div class="vb-form-ctl">
            <input class="input" id="f-model" name="model" value="${esc(model)}" required pattern="gpt-image-.+" placeholder="gpt-image-2" spellcheck="false" list="model-options">
            <datalist id="model-options">
              <option value="gpt-image-2"></option><option value="gpt-image-1.5"></option>
              <option value="gpt-image-1"></option><option value="gpt-image-1-mini"></option>
            </datalist>
          </div>
        </div>
        <div class="vb-form-row">
          <div class="vb-form-label"><label class="label" id="activate-label">${t('onSave')}</label><p class="field-hint">${activateHint()}</p></div>
          <div class="vb-form-ctl"><button type="button" class="switch" role="switch" aria-checked="${activateChoice}" aria-labelledby="activate-label" data-act="toggle-activate"${locked ? ' disabled' : ''}></button></div>
        </div>
      </div>
      <div class="vb-form-foot">
        <button type="button" class="btn btn-ghost" data-act="cancel">${t('cancel')}</button>
        <button type="submit" class="btn btn-default">${t('save')}</button>
      </div>
    </form>`
}

function crumbsHtml(current) {
  return `<div class="vb-crumbs"><span class="muted">${t('title')}</span>${current ? `${ic('chevron-right', 'ic-14')}<span class="vb-crumb-cur">${esc(current)}</span>` : ''}</div>`
}

function shellHtml() {
  const blocked = isBlocked()
  const selected = data.profiles.find(p => p.id === selectedId) || null
  const crumb = view === 'editor' ? (editing ? t('editProfile') : t('addProfile')) : (selected ? selected.name : null)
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
        <p class="vb-legal">${t('privacy')}</p>
      </div>
    </main>
    ${confirmHtml()}
  </div>`
}

function render() {
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
  document.title = `${t('title')} · GPT Image Gen`
  if (view === 'loading') {
    appEl.innerHTML = `<div class="vb-loading">${t('loading')}</div>`
    return
  }
  if (view === 'error') {
    appEl.innerHTML = `<div class="vb-done"><div class="done" role="alert">
      <h1 class="done-title">${t('loadError')}</h1>
      <p class="done-desc">${esc(errorText(loadError))}</p>
      ${languageButton()}
    </div></div>`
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
  keyInput.setCustomValidity('')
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
    showList(next, { message: 'saved', selectId: nextSelected })
  })
}

function activateProfile(id) {
  run(async () => {
    showList(await api('profiles/' + id + '/activate', 'POST'), { message: 'activated', selectId: id })
  })
}

function recheck() {
  run(async () => {
    showList(await api('profiles'), { message: 'checked' })
  })
}

function confirmOk() {
  const pending = confirmState
  if (!pending) return
  confirmState = null
  render()
  if (pending.type === 'delete') {
    run(async () => {
      showList(await api('profiles/' + pending.id, 'DELETE'), { message: 'deleted' })
    })
  } else if (pending.type === 'rebuild') {
    run(async () => {
      showList(await api('master-key/rebuild', 'POST', { confirm: true }), {
        message: 'rebuilt',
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
  input.type = input.type === 'password' ? 'text' : 'password'
  updateKeyButton(button)
}

function updateKeyButton(button) {
  const show = document.getElementById('f-key').type === 'text'
  button.innerHTML = ic(show ? 'eye-off' : 'eye')
  button.setAttribute('aria-label', show ? t('hideKey') : t('showKey'))
}

/* ---------- events ---------- */

appEl.addEventListener('click', event => {
  const el = event.target.closest('[data-act]')
  if (!el || !appEl.contains(el)) return
  const act = el.dataset.act
  if (act === 'language') return switchLanguage()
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
  if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
  if (event.target.name === 'url' && view === 'editor') updateHint()
})

appEl.addEventListener('invalid', event => {
  const input = event.target
  if (input.validity.valueMissing) input.setCustomValidity(t('required'))
  else if (input.validity.typeMismatch) input.setCustomValidity(t('invalidUrl'))
  else if (input.validity.patternMismatch) input.setCustomValidity(t('modelHint'))
}, true)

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

render()
run(async () => {
  const initial = await api('profiles')
  data = initial
  if (!initial.profiles.length && !isBlocked(initial)) startEdit(null)
  else showList(initial)
})
