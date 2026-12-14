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
