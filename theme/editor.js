// editor.js —— 站内创作页（Markdown 编写 + 实时预览 + 发布到 GitHub）
(function () {
  const OWNER = 'HuiXuezz'
  const REPO = 'HuiXuezz.github.io'
  const BRANCH = 'main'
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`
  const TOKEN_KEY = 'blog_github_token'
  const DRAFT_KEY = 'blog_editor_draft'

  const $ = (id) => document.getElementById(id)
  const titleEl = $('editor-title')
  const bodyEl = $('editor-body')
  const previewEl = $('editor-preview')
  const typeEl = $('editor-type')
  const tagsEl = $('editor-tags')
  const pinnedEl = $('editor-pinned')
  const hideDateEl = $('editor-hide-date')
  const coverInput = $('editor-cover')
  const coverName = $('editor-cover-name')
  const coverPreviewWrap = $('editor-cover-preview-wrap')
  const coverPreview = $('editor-cover-preview')
  const coverClearBtn = $('editor-cover-clear')
  const subtitleEl = $('editor-subtitle')
  const statusEl = $('editor-status')
  const modal = $('editor-modal')
  const tokenInput = $('editor-token-input')
  if (!titleEl || !bodyEl) return

  let editPath = null // 比如 content/posts/xxx.md；新建时为 null
  let coverPath = ''     // 已上传封面的路径，如 assets/covers/xxx.jpg
  let coverFile = null   // 新选的本地封面文件（发布时上传）
  function showCoverPreview(src, name) {
    if (!coverPreviewWrap || !coverPreview) return
    if (src) {
      coverPreview.src = src
      coverPreviewWrap.hidden = false
      if (coverName) coverName.textContent = name || ''
    } else {
      coverPreview.removeAttribute('src')
      coverPreviewWrap.hidden = true
      if (coverName) coverName.textContent = ''
    }
  }
  const params = new URLSearchParams(location.search)
  const editParam = params.get('edit')

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const setStatus = (s, isError) => {
    if (!statusEl) return
    statusEl.textContent = s || ''
    statusEl.style.color = isError ? '#c0392b' : ''
  }

  // ---------- 预览渲染（与 build.mjs 的规则一致） ----------
  function renderPreview() {
    if (!previewEl) return
    let text = bodyEl.value || ''
    const codeBlocks = []
    text = text.replace(/```[\s\S]*?```/g, (m) => {
      codeBlocks.push(m)
      return `\n\n@@CODEBLOCK${codeBlocks.length - 1}@@\n\n`
    })
    const maths = []
    text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => {
      maths.push({ expr, display: true })
      return `@@MATH${maths.length - 1}@@`
    })
    text = text.replace(/(^|[^\\$])\$([^$\n]+?)\$(?!\$)/g, (all, pre, expr) => {
      maths.push({ expr, display: false })
      return pre + `@@MATH${maths.length - 1}@@`
    })
    let html = ''
    try { html = window.marked.parse(text) } catch (e) { html = esc(text) }
    html = html.replace(/@@MATH(\d+)@@/g, (_, i) => {
      const m = maths[+i]
      try { return window.katex.renderToString(m.expr.trim(), { displayMode: m.display, throwOnError: false }) }
      catch { return `<code class="math-error">${esc(m.expr)}</code>` }
    })
    html = html.replace(/@@CODEBLOCK(\d+)@@/g, (_, i) => {
      try { return window.marked.parse(codeBlocks[+i]) } catch { return `<pre>${esc(codeBlocks[+i])}</pre>` }
    })
    previewEl.innerHTML = html || '<p class="empty-small">预览会显示在这里。</p>'
  }
  let previewTimer = null
  bodyEl.addEventListener('input', () => {
    clearTimeout(previewTimer)
    previewTimer = setTimeout(renderPreview, 120)
  })

  // ---------- 工具栏 ----------
  function insertAtCursor(before, after, placeholder) {
    const start = bodyEl.selectionStart, end = bodyEl.selectionEnd
    const selected = bodyEl.value.slice(start, end) || placeholder || ''
    const text = before + selected + after
    bodyEl.setRangeText(text, start, end, 'end')
    bodyEl.focus()
    renderPreview()
  }
  document.querySelectorAll('[data-md]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.md
      if (act === 'h2') insertAtCursor('\n## ', '\n', '小标题')
      else if (act === 'h3') insertAtCursor('\n### ', '\n', '三级标题')
      else if (act === 'bold') insertAtCursor('**', '**', '加粗文字')
      else if (act === 'italic') insertAtCursor('*', '*', '斜体文字')
      else if (act === 'strike') insertAtCursor('~~', '~~', '删除线文字')
      else if (act === 'quote') insertAtCursor('\n> ', '\n', '引用内容')
      else if (act === 'code') insertAtCursor('\n```\n', '\n```\n', '代码')
      else if (act === 'math') insertAtCursor('\n$$\n', '\n$$\n', '公式（LaTeX）')
      else if (act === 'inlinemath') insertAtCursor('$', '$', '公式')
      else if (act === 'link') insertAtCursor('[', '](https://)', '链接文字')
      else if (act === 'ul') insertAtCursor('\n- ', '\n', '列表项')
      else if (act === 'table') insertAtCursor('\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n', '', '')
    })
  })

  // ---------- 编辑 / 预览 切换 ----------
  const tabEdit = $('tab-edit')
  const tabPreview = $('tab-preview')
  function showMode(preview) {
    if (preview) {
      renderPreview()
      bodyEl.hidden = true
      previewEl.hidden = false
    } else {
      bodyEl.hidden = false
      previewEl.hidden = true
    }
    if (tabEdit) tabEdit.classList.toggle('active', !preview)
    if (tabPreview) tabPreview.classList.toggle('active', preview)
  }
  if (tabEdit) tabEdit.addEventListener('click', () => showMode(false))
  if (tabPreview) tabPreview.addEventListener('click', () => showMode(true))

  // ---------- 草稿 ----------
  let saveTimer = null
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        title: titleEl.value, subtitle: subtitleEl.value, body: bodyEl.value, type: typeEl.value,
        tags: tagsEl.value, pinned: !!(pinnedEl && pinnedEl.checked), hideDate: !!(hideDateEl && hideDateEl.checked), coverPath, editPath, at: Date.now(),
      }))
    } catch (e) {}
    setStatus('已保存')
  }
  function scheduleSave() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          title: titleEl.value, subtitle: subtitleEl.value, body: bodyEl.value, type: typeEl.value,
          tags: tagsEl.value, pinned: !!(pinnedEl && pinnedEl.checked), hideDate: !!(hideDateEl && hideDateEl.checked), coverPath, editPath, at: Date.now(),
        }))
      } catch (e) {}
    }, 600)
  }
  ;[titleEl, subtitleEl, bodyEl, typeEl, tagsEl, pinnedEl, hideDateEl].forEach(el => el && el.addEventListener('input', scheduleSave))
  if (coverInput) coverInput.addEventListener('change', () => {
    const f = coverInput.files && coverInput.files[0]
    if (!f) return
    coverFile = f
    showCoverPreview(URL.createObjectURL(f), f.name)
    scheduleSave()
  })
  if (coverClearBtn) coverClearBtn.addEventListener('click', () => {
    coverFile = null
    coverPath = ''
    if (coverInput) coverInput.value = ''
    showCoverPreview('', '')
    scheduleSave()
  })

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY) } catch (e) {}
  }
  function loadDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
      if (!d) return false
      if (!d.title && !d.body) return false
      titleEl.value = d.title || ''
      bodyEl.value = d.body || ''
      typeEl.value = d.type || 'posts'
      tagsEl.value = d.tags || ''
      if (pinnedEl) pinnedEl.checked = !!d.pinned
      if (hideDateEl) hideDateEl.checked = !!d.hideDate
      subtitleEl.value = d.subtitle || d.summary || ''
      coverPath = d.coverPath || ''
      if (coverPath) showCoverPreview(coverPath, '')
      editPath = d.editPath || null
      renderPreview()
      setStatus('已恢复')
      return true
    } catch (e) { return false }
  }

  // ---------- 阅读 / 发布 ----------
  function base64EncodeBytes(bytes) {
    let bin = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
    }
    return btoa(bin)
  }
  function base64EncodeUtf8(str) {
    return base64EncodeBytes(new TextEncoder().encode(str))
  }
  function base64DecodeUtf8(b64) {
    const bin = atob(b64.replace(/\n/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  }
  function apiHeaders() {
    const token = localStorage.getItem(TOKEN_KEY)
    const h = { Accept: 'application/vnd.github+json' }
    if (token) h.Authorization = `Bearer ${token}`
    return h
  }
  function encodePath(p) {
    return p.split('/').map(encodeURIComponent).join('/')
  }
  async function uploadCover(file) {
    if (!file) return ''
    if (!/^image\//.test(file.type || '')) throw new Error('封面必须是图片')
    const extMatch = /\.([a-z0-9]+)$/i.exec(file.name || '')
    const ext = (extMatch ? extMatch[1] : 'jpg').toLowerCase()
    const name = 'cover-' + Date.now() + '.' + ext
    const path = 'content/covers/' + name
    const buf = await file.arrayBuffer()
    const content = base64EncodeBytes(new Uint8Array(buf))
    const res = await fetch(`${API}/contents/${encodePath(path)}`, {
      method: 'PUT',
      headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Upload cover: ' + name, content, branch: BRANCH }),
    })
    if (!res.ok) {
      const t = await res.text()
      throw new Error(`封面上传失败 (${res.status})：${t.slice(0, 140)}`)
    }
    return 'assets/covers/' + name
  }
  function slugify(s) {
    const v = String(s || '').trim()
      .replace(/[\\/:*?"<>|#%&{}$!'@+`=;,()\[\]]/g, ' ')
      .replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
      .slice(0, 60)
    return v || ('post-' + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, ''))
  }
  function parseFrontMatter(text) {
    text = String(text || '').replace(/^\uFEFF/, '')
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
    if (!m) return { meta: {}, body: text }
    const meta = {}
    for (const line of m[1].split(/\r?\n/)) {
      const mm = /^([\w\u4e00-\u9fff-]+)\s*:\s*(.*)$/.exec(line.trim())
      if (!mm) continue
      let v = mm[2].trim()
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map(x => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
      else v = v.replace(/^['"]|['"]$/g, '')
      meta[mm[1]] = v
    }
    return { meta, body: text.slice(m[0].length) }
  }
  function buildMarkdown() {
    const title = titleEl.value.trim()
    const subtitle = subtitleEl.value.trim()
    const tags = tagsEl.value.split('#').map(s => s.trim().replace(/^#+/, '')).filter(Boolean)
    const date = new Date().toISOString().slice(0, 10)
    const pinned = pinnedEl && pinnedEl.checked ? '\npinned: true' : ''
    const hideDate = hideDateEl && hideDateEl.checked ? '\nhideDate: true' : ''
    const cover = coverPath ? `\ncover: ${coverPath}` : ''
    return `---\ntitle: ${title}\nsubtitle: ${subtitle}\ndate: ${date}\ntags: [${tags.join(', ')}]${pinned}${hideDate}${cover}\n---\n\n${bodyEl.value.trim()}\n`
  }

  async function publish() {
    const title = titleEl.value.trim()
    if (!title) { setStatus('标题不能为空', true); titleEl.focus(); return }
    if (!bodyEl.value.trim()) { setStatus('正文不能为空', true); bodyEl.focus(); return }
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) { openModal(); return }

    const typeDir = typeEl.value // posts 或 notes
    const path = editPath || `content/${typeDir}/${slugify(title)}.md`
    const url = `${API}/contents/${encodePath(path)}`

    setStatus('发布中…')
    try {
      if (coverFile) {
        setStatus('上传封面…')
        coverPath = await uploadCover(coverFile)
        coverFile = null
        if (coverInput) coverInput.value = ''
        if (coverName) coverName.textContent = coverPath.split('/').pop()
      }
      const markdown = buildMarkdown()
      // 先看是否已存在，拿 sha（更新时必需）
      let sha = null
      const head = await fetch(`${url}?ref=${BRANCH}`, { headers: apiHeaders(), cache: 'no-store' })
      if (head.ok) {
        const j = await head.json()
        sha = j.sha
      } else if (head.status !== 404) {
        const t = await head.text()
        throw new Error(`读取仓库失败 (${head.status})：${t.slice(0, 120)}`)
      }
      const body = {
        message: (sha ? 'Update' : 'Add') + `: ${title}`,
        content: base64EncodeUtf8(markdown),
        branch: BRANCH,
      }
      if (sha) body.sha = sha
      const res = await fetch(url, {
        method: 'PUT',
        headers: { ...apiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`GitHub ${res.status}：${t.slice(0, 160)}`)
      }
      const result = await res.json()
      editPath = path
      clearDraft()
      setStatus('已发布')
      console.log('published', result.content && result.content.html_url)
    } catch (e) {
      setStatus('发布失败：' + (e && e.message ? e.message : e), true)
    }
  }

  async function loadForEdit() {
    if (!editParam) return
    const rel = 'content/' + editParam.replace(/^\/+/, '')
    const path = rel.endsWith('.md') ? rel : rel + '.md'
    setStatus('读取中…')
    try {
      const url = `${API}/contents/${encodePath(path)}?ref=${BRANCH}`
      const res = await fetch(url, { headers: apiHeaders(), cache: 'no-store' })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const j = await res.json()
      const raw = base64DecodeUtf8(j.content || '')
      const { meta, body } = parseFrontMatter(raw)
      titleEl.value = meta.title || ''
      tagsEl.value = Array.isArray(meta.tags) ? meta.tags.map(t => '#' + t).join(' ') : (meta.tags ? '#' + meta.tags : '')
      if (pinnedEl) pinnedEl.checked = /^(true|1|yes|是)$/i.test(String(meta.pinned || '').toLowerCase()) || meta.pinned === true
      if (hideDateEl) hideDateEl.checked = /^(true|1|yes|是)$/i.test(String(meta.hideDate || '').toLowerCase()) || meta.hideDate === true
      subtitleEl.value = meta.subtitle || meta.summary || ''
      coverPath = meta.cover || ''
      coverFile = null
      if (coverPath) showCoverPreview(coverPath, coverPath.split('/').pop())
      else showCoverPreview('', '')
      typeEl.value = path.includes('/notes/') ? 'notes' : 'posts'
      bodyEl.value = body
      editPath = path
      renderPreview()
      setStatus('已载入')
    } catch (e) {
      setStatus('读取失败：' + (e && e.message ? e.message : e), true)
    }
  }

  // ---------- Token 设置弹窗 ----------
  function openModal() {
    if (!modal) return
    modal.hidden = false
    if (tokenInput) tokenInput.value = localStorage.getItem(TOKEN_KEY) || ''
    if (tokenInput) tokenInput.focus()
  }
  function closeModal() { if (modal) modal.hidden = true }
  const tokenBtn = $('editor-token')
  if (tokenBtn) tokenBtn.addEventListener('click', openModal)
  const tokenSave = $('editor-token-save')
  if (tokenSave) tokenSave.addEventListener('click', () => {
    if (tokenInput && tokenInput.value.trim()) localStorage.setItem(TOKEN_KEY, tokenInput.value.trim())
    closeModal()
    setStatus('Token 已保存')
  })
  const tokenClear = $('editor-token-clear')
  if (tokenClear) tokenClear.addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY)
    if (tokenInput) tokenInput.value = ''
    setStatus('已清除 Token')
  })
  const tokenClose = $('editor-token-close')
  if (tokenClose) tokenClose.addEventListener('click', closeModal)

  // ---------- 按钮 ----------
  const publishBtn = $('editor-publish')
  if (publishBtn) publishBtn.addEventListener('click', publish)
  const draftBtn = $('editor-save')
  if (draftBtn) draftBtn.addEventListener('click', saveDraft)
  const newBtn = $('editor-new')
  if (newBtn) newBtn.addEventListener('click', () => {
    if (titleEl.value || bodyEl.value) {
      if (!confirm('新建会清空当前内容，确定吗？（可以先点「保存草稿」）')) return
    }
    titleEl.value = ''
    subtitleEl.value = ''
    bodyEl.value = ''
    tagsEl.value = ''
    if (pinnedEl) pinnedEl.checked = false
    if (hideDateEl) hideDateEl.checked = false
    coverFile = null
    coverPath = ''
    if (coverInput) coverInput.value = ''
    showCoverPreview('', '')
    editPath = null
    clearDraft()
    renderPreview()
    setStatus('已新建')
  })
  const downloadBtn = $('editor-download')
  if (downloadBtn) downloadBtn.addEventListener('click', () => {
    const md = buildMarkdown()
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = slugify(titleEl.value) + '.md'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  })

  // ---------- 初始化 ----------
  if (editParam) {
    loadForEdit()
  } else {
    loadDraft()
  }
  renderPreview()
})()
