// main.js —— 主题切换 + 本地搜索
(function () {
  const root = document.documentElement;
  const saved = localStorage.getItem('blog-theme');
  if (saved) root.setAttribute('data-theme', saved);
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    const syncThemeIcon = () => {
      btn.textContent = root.getAttribute('data-theme') === 'dark' ? '🌙' : '☀';
    };
    syncThemeIcon();
    btn.addEventListener('click', () => {
      const cur = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', cur);
      localStorage.setItem('blog-theme', cur);
      syncThemeIcon();
    });
  }

  // 右上角 MENU 下拉
  const menuBtn = document.getElementById('menu-toggle');
  const menuPanel = document.getElementById('menu-panel');
  if (menuBtn && menuPanel) {
    const setOpen = (open) => {
      menuPanel.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(menuPanel.hidden);
    });
    document.addEventListener('click', (e) => {
      if (!menuPanel.hidden && !e.target.closest('#corner-menu')) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setOpen(false);
    });
  }

  // 搜索（出现在侧栏）
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  if (input && results) {
    const data = window.SEARCH_INDEX || [];
    const base = document.body.dataset.base || '';
    const typeName = t => (t === 'note' ? '笔记' : '随笔');
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    function render(q) {
      const ql = q.trim().toLowerCase();
      if (!ql) { results.innerHTML = ''; return; }
      const hits = data.filter(d =>
        d.title.toLowerCase().includes(ql) ||
        d.text.toLowerCase().includes(ql) ||
        (d.tags || []).some(t => t.toLowerCase().includes(ql))
      ).slice(0, 10);
      results.innerHTML = hits.length
        ? hits.map(h => {
            const idx = h.text.toLowerCase().indexOf(ql);
            const snippet = idx >= 0
              ? esc(h.text.slice(Math.max(0, idx - 16), idx + 46))
              : esc(h.text.slice(0, 60));
            return `<div class="search-hit">
              <a class="hit-title" href="${base}${h.url}">${esc(h.title)}</a>
              <span class="hit-meta">${esc(h.date)} · ${typeName(h.type)}</span>
              <div class="hit-snippet">${snippet}</div>
            </div>`;
          }).join('')
        : '<div class="search-hit">没有找到相关内容。</div>';
    }
    input.addEventListener('input', () => render(input.value));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') render(input.value); });
  }

  // 标签筛选（?tag=xxx）
  const params = new URLSearchParams(location.search);
  const tag = params.get('tag');
  if (tag) {
    const items = document.querySelectorAll('.post-item');
    let shown = 0;
    items.forEach(it => {
      const tags = (it.dataset.tags || '').split('|').filter(Boolean);
      if (tags.includes(tag)) { shown++; } else { it.style.display = 'none'; }
    });
    const h2 = document.querySelector('.list-header h2');
    if (h2) h2.textContent = h2.textContent + ' · 标签：' + tag;
    if (shown === 0) {
      const box = document.querySelector('.main');
      if (box) box.insertAdjacentHTML('beforeend', '<div class="empty-box"><p>没有带这个标签的内容。</p></div>');
    }
  }
})();

// 文章操作：置顶 / 删除（通过 GitHub API，需要浏览器里保存的 Token）
(function () {
  const tools = document.querySelector('.article-tools')
  if (!tools) return
  const OWNER = 'HuiXuezz'
  const REPO = 'HuiXuezz.github.io'
  const BRANCH = 'main'
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`
  const TOKEN_KEY = 'blog_github_token'
  const path = tools.dataset.path
  const pinnedNow = tools.dataset.pinned === '1'
  const hideDateNow = tools.dataset.hideDate === '1'
  const pinBtn = document.getElementById('pin-btn')
  const hideDateBtn = document.getElementById('hide-date-btn')
  const delBtn = document.getElementById('delete-btn')
  const base = document.body.dataset.base || ''
  const encPath = path.split('/').map(encodeURIComponent).join('/')

  function token() { return localStorage.getItem(TOKEN_KEY) || '' }
  function needToken() {
    if (token()) return true
    alert('请先在创作页的 GitHub 设置里填入 Token')
    location.href = base + 'editor.html'
    return false
  }
  function b64enc(str) {
    const bytes = new TextEncoder().encode(str)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    return btoa(bin)
  }
  function b64dec(b64) {
    const bin = atob((b64 || '').replace(/\n/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  }
  async function gh(method, url, body) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token()}` }
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(url, { method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined })
    if (!res.ok) {
      const t = await res.text()
      const err = new Error(`GitHub ${res.status}：${t.slice(0, 160)}`)
      err.status = res.status
      throw err
    }
    return res.json()
  }
  function setFrontField(raw, field, value) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(raw)
    const re = new RegExp(`^\\s*${field}\\s*:`, 'i')
    if (!m) return `---\n${field}: ${value}\n---\n\n${raw}`
    const fm = m[1].split(/\r?\n/).filter(line => !re.test(line))
    if (value !== null) fm.push(`${field}: ${value}`)
    return `---\n${fm.join('\n')}\n---\n` + raw.slice(m[0].length)
  }
  function setPinned(raw, value) { return setFrontField(raw, 'pinned', value) }

  if (pinBtn) pinBtn.addEventListener('click', async () => {
    if (!needToken()) return
    pinBtn.disabled = true
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const cur = await gh('GET', `${API}/contents/${encPath}?ref=${BRANCH}`)
          const raw = b64dec(cur.content)
          const next = setPinned(raw, pinnedNow ? null : 'true')
          await gh('PUT', `${API}/contents/${encPath}`, {
            message: (pinnedNow ? 'Unpin: ' : 'Pin: ') + path.split('/').pop(),
            content: b64enc(next), sha: cur.sha, branch: BRANCH,
          })
          location.reload()
          break
        } catch (e) {
          if (e && e.status === 404) {
            alert('文章不存在，可能已被删除')
            location.href = base + 'index.html?t=' + Date.now()
            return
          }
          if (e && e.status === 409 && attempt === 0) continue
          throw e
        }
      }
    } catch (e) {
      alert('操作失败：' + (e && e.message ? e.message : e))
      pinBtn.disabled = false
    }
  })

  if (hideDateBtn) hideDateBtn.addEventListener('click', async () => {
    if (!needToken()) return
    hideDateBtn.disabled = true
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const cur = await gh('GET', `${API}/contents/${encPath}?ref=${BRANCH}`)
          const raw = b64dec(cur.content)
          const next = setFrontField(raw, 'hideDate', hideDateNow ? null : 'true')
          await gh('PUT', `${API}/contents/${encPath}`, {
            message: (hideDateNow ? 'Show date: ' : 'Hide date: ') + path.split('/').pop(),
            content: b64enc(next), sha: cur.sha, branch: BRANCH,
          })
          location.reload()
          break
        } catch (e) {
          if (e && e.status === 404) {
            alert('文章不存在，可能已被删除')
            location.href = base + 'index.html?t=' + Date.now()
            return
          }
          if (e && e.status === 409 && attempt === 0) continue
          throw e
        }
      }
    } catch (e) {
      alert('操作失败：' + (e && e.message ? e.message : e))
      hideDateBtn.disabled = false
    }
  })

  async function waitForBuildAndGoHome() {
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 2000))
      try {
        const u = new URL(location.href)
        u.searchParams.set('t', Date.now())
        const res = await fetch(u.toString(), { cache: 'no-store' })
        if (res.status === 404) break
      } catch (e) {}
    }
    location.href = base + 'index.html?t=' + Date.now()
  }

  if (delBtn) delBtn.addEventListener('click', async () => {
    if (!needToken()) return
    if (!confirm('确定删除这篇文章吗？')) return
    delBtn.disabled = true
    delBtn.textContent = '删除中…'
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const cur = await gh('GET', `${API}/contents/${encPath}?ref=${BRANCH}`)
          await gh('DELETE', `${API}/contents/${encPath}`, {
            message: 'Delete: ' + path.split('/').pop(), sha: cur.sha, branch: BRANCH,
          })
          await waitForBuildAndGoHome()
          break
        } catch (e) {
          if (e && e.status === 404) {
            alert('文章已经删除')
            location.href = base + 'index.html?t=' + Date.now()
            return
          }
          if (e && e.status === 409 && attempt === 0) continue
          throw e
        }
      }
    } catch (e) {
      alert('删除失败：' + (e && e.message ? e.message : e))
      delBtn.disabled = false
      delBtn.textContent = '删除'
    }
  })
})();
