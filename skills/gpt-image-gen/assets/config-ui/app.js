const el = id => document.getElementById(id)
const token = location.hash.slice(1)
history.replaceState(null, '', '/')

let state
let editing
let busy = false

async function api(path, method = 'GET', body = {}) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'X-Session-Token': token, 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

async function run(action) {
  if (busy) return
  busy = true
  el('error').hidden = true
  el('notice').textContent = ''
  try {
    await action()
  }
  catch (error) {
    el('error').textContent = error instanceof TypeError
      ? '无法连接本地服务。请重新打开配置页面。'
      : error.message
    el('error').hidden = false
  }
  finally {
    busy = false
  }
}

function node(tag, text, style = '') {
  const item = document.createElement(tag)
  item.textContent = text
  item.className = style
  return item
}

function button(label, action, style) {
  const item = node('button', label, style)
  item.onclick = () => run(action)
  return item
}

function showList(data, message = '') {
  state = data
  el('form').reset()
  el('editor').hidden = true
  el('manager').hidden = false
  el('notice').textContent = message
  const missing = data.master_key_status === 'missing'
  const blocked = missing || data.master_key_status === 'invalid'
  el('add').hidden = blocked
  el('recovery').hidden = !blocked
  el('rebuild').hidden = !missing
  if (blocked) {
    el('recovery-title').textContent = missing ? '找不到本机密钥' : '无法使用本机密钥'
    el('recovery-help').textContent = (missing
      ? '请先从备份还原原密钥，再点「重新检查」。没有备份时可重建密钥，之后需要逐项重新填写 API Key。'
      : '请检查密钥文件和目录权限，并确认密钥与配置匹配。必要时先备份并移走异常文件，再点「重新检查」。')
      + ' 文件位置为 ~/.local/share/gpt-image-gen-v2/master.key'
  }
  const list = el('list')
  list.replaceChildren()
  if (!blocked && !data.active_profile_id) {
    list.append(node('p', data.profiles.length ? '当前没有启用的服务，请选择一项启用。' : '尚未添加服务。'))
  }
  for (const profile of data.profiles) {
    const active = profile.id === data.active_profile_id && profile.key_valid
    const path = 'profiles/' + profile.id
    const card = node('article', '', active ? 'active' : '')
    const title = node('h2', profile.name)
    if (active) title.append(node('span', '使用中', 'badge'))
    const details = node('div', '', 'details')
    const keyStatus = blocked ? '等待恢复本机密钥' : profile.key_valid ? 'API Key 已设置' : '请重新填写 API Key'
    details.append(node('code', profile.model), node('span', keyStatus, profile.key_valid ? '' : 'danger'))
    card.append(title, node('p', profile.base_url, 'url'), details)
    list.append(card)
    if (blocked) continue
    const actions = node('div', '', 'buttons')
    if (!active && profile.key_valid) {
      actions.append(button('启用', async () => {
        showList(await api(path + '/activate', 'POST'), '已切换服务。')
      }))
    }
    actions.append(button('编辑', () => edit(profile)), button('删除', async () => {
      const warning = active ? '删除后需要重新选择服务。' : ''
      if (confirm('确定删除「' + profile.name + '」及其 API Key？' + warning)) {
        showList(await api(path, 'DELETE'), '已删除配置。')
      }
    }, 'danger'))
    card.append(actions)
  }
}

function updateHint() {
  const unchanged = editing && editing.base_url === el('url').value.trim().replace(/\/+$/, '')
  el('key').required = !unchanged || !editing.key_valid
  el('hint').textContent = !editing ? '仅向上方地址发送密钥，请确认该服务可信。'
    : !unchanged ? '服务地址已更改，请重新输入 API Key。'
      : editing.key_valid ? '留空保留原 API Key，填写新值可替换。' : '请核对服务地址后重新填写 API Key。'
}

function edit(profile = null) {
  editing = profile
  const first = state.profiles.length === 0
  const active = profile && state.active_profile_id === profile.id
  el('manager').hidden = true
  el('editor').hidden = false
  el('heading').textContent = profile ? '编辑配置' : '新增配置'
  el('name').value = profile?.name ?? (first ? 'OpenAI 官方' : '')
  el('url').value = profile?.base_url ?? 'https://api.openai.com/v1'
  el('model').value = profile?.model ?? 'gpt-image-2'
  el('key').value = ''
  el('key').type = 'password'
  el('reveal').textContent = '显示'
  el('activate').checked = el('activate').disabled = Boolean(first || active)
  updateHint()
  el('name').focus()
}

el('url').oninput = updateHint
el('reveal').onclick = () => {
  const hidden = el('key').type === 'password'
  el('key').type = hidden ? 'text' : 'password'
  el('reveal').textContent = hidden ? '隐藏' : '显示'
}
el('add').onclick = () => run(() => edit())
el('refresh').onclick = () => run(async () => showList(await api('profiles')))
el('rebuild').onclick = () => run(async () => {
  if (!confirm('确定重建本机密钥？新密钥无法解密原有 API Key。服务信息和原密文会保留，直到你逐项重新填写。')) return
  const data = await api('master-key/rebuild', 'POST', { confirm: true })
  showList(data, '已重建本机密钥。请编辑需要使用的服务，重新填写 API Key。')
})
el('cancel').onclick = () => run(() => showList(state))
el('form').onsubmit = (event) => {
  event.preventDefault()
  run(async () => {
    const data = await api(editing ? 'profiles/' + editing.id : 'profiles', editing ? 'PUT' : 'POST', {
      name: el('name').value,
      base_url: el('url').value,
      api_key: el('key').value,
      model: el('model').value,
      activate: el('activate').checked,
    })
    showList(data, '配置已保存。')
  })
}
el('finish').onclick = () => run(async () => {
  await api('finish', 'POST')
  el('manager').hidden = true
  el('notice').textContent = '配置会话已结束，可以关闭此页面。'
})
run(async () => {
  showList(await api('profiles'))
  if (!state.profiles.length && !el('add').hidden) edit()
})
