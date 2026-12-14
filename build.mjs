// build.mjs —— 把 content/ 里的 Markdown 生成静态网站到 site/
// 用法：在 blog 目录下执行 node build.mjs（或双击 build.cmd）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import katex from 'katex'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const CONTENT = path.join(ROOT, 'content')
const OUT = path.join(ROOT, 'site')
const THEME = path.join(ROOT, 'theme')

const SITE_TITLE = 'HuiXuezz 的博客'
const SITE_SUBTITLE = '一点飞行的学习，一点生活的记录'
const SITE_DESC = SITE_SUBTITLE
const AUTHOR = 'HuiXuezz'
const GITHUB_URL = 'https://github.com/HuiXuezz'
const ANNOUNCEMENT = '欢迎来到我的博客。这里会记录飞行原理的学习、物理实验的数据处理，以及平时的一些想法。'

// ---------- 工具 ----------
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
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

// 先把代码块和公式「护起来」，marked 不会破坏 LaTeX 里的下划线/星号
function markdownToHtml(body) {
  const codeBlocks = []
  let text = body.replace(/```[\s\S]*?```/g, (m) => {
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
  let html = marked.parse(text)
  html = html.replace(/@@MATH(\d+)@@/g, (_, i) => {
    const m = maths[+i]
    try { return katex.renderToString(m.expr.trim(), { displayMode: m.display, throwOnError: false }) }
    catch { return `<code class="math-error">${escapeHtml(m.expr)}</code>` }
  })
  html = html.replace(/@@CODEBLOCK(\d+)@@/g, (_, i) => marked.parse(codeBlocks[+i]))
  return html
}

function stripMarkdown(md) {
  return md
    .replace(/^---[\s\S]*?---\r?\n/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`_~\-]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

function readDir(dir) {
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.md')) continue
    const raw = fs.readFileSync(path.join(dir, f), 'utf8')
    const { meta, body } = parseFrontMatter(raw)
    const slug = f.replace(/\.md$/, '').replace(/\s+/g, '-')
    out.push({
      slug,
      title: Array.isArray(meta.title) ? meta.title[0] : (meta.title || slug),
      subtitle: (meta.subtitle || '').toString(),
      date: (meta.date || '').toString(),
      pinned: /^(true|1|yes|是)$/i.test(String(meta.pinned || '').toLowerCase()) || meta.pinned === true,
      hideDate: /^(true|1|yes|是)$/i.test(String(meta.hideDate || '').toLowerCase()) || meta.hideDate === true,
      cover: (meta.cover || '').toString(),
      tags: Array.isArray(meta.tags) ? meta.tags : (meta.tags ? [meta.tags] : []),
      summary: meta.summary || meta.subtitle || stripMarkdown(body).slice(0, 120),
      body,
      html: markdownToHtml(body),
    })
  }
  out.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || String(b.date).localeCompare(String(a.date)))
  return out
}

// ---------- 公共块 ----------
function dateParts(date) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(date || ''))
  if (!m) return { y: '', mo: '', d: '', full: date || '' }
  return { y: m[1], mo: m[2].padStart(2, '0'), d: m[3].padStart(2, '0'), full: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` }
}

function postUrl(item, base, type) {
  return type === 'post' ? `${base}posts/${encodeURIComponent(item.slug)}.html` : `${base}notes/${encodeURIComponent(item.slug)}.html`
}

function coverUrl(item, base) {
  const c = String(item.cover || '').trim()
  if (!c) return ''
  return /^https?:\/\//i.test(c) ? c : `${base}${c.replace(/^\.?\//, '')}`
}

// 文章卡片（参考博客园：标题 / 元信息 / 摘要 / 阅读全文）
function postEntry(item, base, type, author = AUTHOR) {
  const p = dateParts(item.date)
  const url = postUrl(item, base, type)
  const tags = item.tags.map(t => `<a class="tag" href="${base}index.html?tag=${encodeURIComponent(t)}">${escapeHtml(t)}</a>`).join(' ')
  const cover = coverUrl(item, base)
  return `<div class="post-item" data-tags="${escapeHtml(item.tags.join('|'))}">
  ${cover ? `<a class="post-cover" href="${url}"><img src="${escapeHtml(cover)}" alt="${escapeHtml(item.title)}" loading="lazy"></a>` : ''}
  <h3 class="post-title">${item.pinned ? '<span class="pin-badge">置顶</span>' : ''}<a href="${url}">${escapeHtml(item.title)}</a>${tags ? ' ' + tags : ''}</h3>
  <div class="post-meta">
    ${item.hideDate ? '' : `<span class="meta-item"><span class="meta-ico">◷</span>发表于 ${escapeHtml(p.full)}</span>`}
    <span class="meta-item"><span class="meta-ico">◉</span>阅读(0)</span>
    <span class="meta-item"><span class="meta-ico">▣</span>评论(0)</span>
    <span class="meta-item"><span class="meta-ico">♡</span>推荐(0)</span>
  </div>
  <div class="post-summary-row"><span class="summary-label">摘要：</span>${escapeHtml(item.summary)}</div>
  <div class="post-read"><a class="read-more" href="${url}">阅读全文 »</a></div>
</div>`
}

// 右侧边栏
function sidebar({ base, posts, notes }) {
  const all = [...posts.map(p => ({ ...p, type: 'post' })), ...notes.map(n => ({ ...n, type: 'note' }))]

  // 标签云
  const tagCount = new Map()
  for (const it of all) for (const t of it.tags) tagCount.set(t, (tagCount.get(t) || 0) + 1)
  const tagCloud = [...tagCount.entries()].sort((a, b) => b[1] - a[1])
    .map(([t, c]) => `<a class="side-tag" href="${base}index.html?tag=${encodeURIComponent(t)}">${escapeHtml(t)} <span>(${c})</span></a>`).join('')

  // 归档
  const archives = new Map()
  for (const it of all) {
    const p = dateParts(it.date)
    const key = p.y && p.mo ? `${p.y}年${p.mo}月` : '未分类'
    archives.set(key, (archives.get(key) || 0) + 1)
  }
  const archiveList = [...archives.entries()].map(([k, c]) => `<li><a href="#">${escapeHtml(k)}</a> (${c})</li>`).join('')

  // 最新随笔
  const latest = all.slice(0, 8).map(it => `<li><a href="${postUrl(it, base, it.type)}">${escapeHtml(it.title)}</a></li>`).join('')

  return `<aside class="sidebar">
  <div class="widget">
    <h4>公告</h4>
    <p class="notice">${escapeHtml(ANNOUNCEMENT)}</p>
  </div>
  <div class="widget">
    <h4>搜索</h4>
    <div class="side-search">
      <input id="search-input" type="search" placeholder="搜索标题 / 标签 / 正文" autocomplete="off">
      <div id="search-results" class="search-results"></div>
    </div>
  </div>
  <div class="widget">
    <h4>标签</h4>
    <div class="tag-cloud">${tagCloud || '<span class="empty-small">暂无标签</span>'}</div>
  </div>
  <div class="widget">
    <h4>随笔档案</h4>
    <ul class="side-list">${archiveList || '<li>暂无</li>'}</ul>
  </div>
  <div class="widget">
    <h4>最新随笔</h4>
    <ul class="side-list">${latest || '<li>暂无</li>'}</ul>
  </div>
  <div class="widget">
    <h4>链接</h4>
    <ul class="side-list">
      <li><a href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub：HuiXuezz</a></li>
    </ul>
  </div>
</aside>`
}

// ---------- 页面模板 ----------
function layout({ pageTitle, base, main, posts, notes, active = '', wide = false, hideHero = false, extraHead = '', extraScripts = '' }) {
  const nav = (href, label) => `<a class="${active === label ? 'active' : ''}" href="${base}${href}">${label}</a>`
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle ? pageTitle + ' - ' + SITE_TITLE : SITE_TITLE)}</title>
<meta name="description" content="${escapeHtml(SITE_DESC)}">
<link rel="stylesheet" href="${base}assets/katex/katex.min.css">
<link rel="stylesheet" href="${base}assets/style.css">
${extraHead}
</head>
<body data-base="${base}">

<div class="corner-menu" id="corner-menu">
  <button id="menu-toggle" class="corner-btn" type="button" aria-expanded="false" aria-controls="menu-panel">
    <span class="menu-icon">☰</span><span class="menu-label">MENU</span>
  </button>
  <button id="theme-toggle" class="theme-pill" type="button" aria-label="切换深浅色">☀</button>
  <nav id="menu-panel" class="menu-panel" aria-label="主导航" hidden>
    <a class="${active === '首页' ? 'active' : ''}" href="${base}index.html">首页</a>
    <a class="${active === '随笔' ? 'active' : ''}" href="${base}posts.html">随笔</a>
    <a class="${active === '笔记' ? 'active' : ''}" href="${base}notes.html">笔记</a>
    <a class="${active === '创作' ? 'active' : ''}" href="${base}editor.html">创作</a>
  </nav>
</div>

${hideHero ? '' : `<div class="blog-hero">
  <div class="hero-overlay"></div>
  <div class="hero-inner">
    <div class="hero-art">HuiXuezz</div>
  </div>
</div>`}

<div class="wrap ${wide ? 'editor-wrap' : 'layout'}">
  <main class="main">${main}</main>
</div>

<footer class="site-footer">
  <div class="wrap">
    <p>© ${new Date().getFullYear()} ${escapeHtml(SITE_TITLE)} · 由 Markdown 生成</p>
  </div>
</footer>
<script src="${base}assets/search-index.js"></script>
<script src="${base}assets/main.js"></script>
${extraScripts}
</body>
</html>`
}

function renderList({ items, base, type, heading, posts, notes, active }) {
  const cards = items.length
    ? items.map(i => postEntry(i, base, type)).join('\n')
    : `<div class="empty-box"><p>还没有内容。</p><p class="hint">在 <code>content/${type === 'post' ? 'posts' : 'notes'}/</code> 里新建一个 <code>.md</code> 文件，再双击 <code>build.cmd</code> 就会出现在这里。</p></div>`
  const main = `<div class="list-header"><h2>${escapeHtml(heading)}</h2><span class="count">共 ${items.length} 篇</span></div>\n${cards}`
  return layout({ pageTitle: heading, base, main, posts, notes, active })
}

// ---------- 构建 ----------
const posts = readDir(path.join(CONTENT, 'posts'))
const notes = readDir(path.join(CONTENT, 'notes'))

for (const sub of ['posts', 'notes']) {
  const d = path.join(OUT, sub)
  if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true })
  fs.mkdirSync(d, { recursive: true })
}
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true })

// KaTeX 资源（只复制一次）
try {
  const katexDist = path.join(ROOT, 'node_modules', 'katex', 'dist')
  const destKatex = path.join(OUT, 'assets', 'katex')
  if (fs.existsSync(katexDist)) {
    fs.mkdirSync(path.join(destKatex, 'fonts'), { recursive: true })
    fs.copyFileSync(path.join(katexDist, 'katex.min.css'), path.join(destKatex, 'katex.min.css'))
    for (const f of fs.readdirSync(path.join(katexDist, 'fonts'))) {
      if (f.endsWith('.woff2') || f.endsWith('.woff')) {
        fs.copyFileSync(path.join(katexDist, 'fonts', f), path.join(destKatex, 'fonts', f))
      }
    }
  }
} catch (e) { console.warn('katex 复制失败:', e.message) }

// 主题文件
if (fs.existsSync(THEME)) {
  for (const f of fs.readdirSync(THEME)) fs.copyFileSync(path.join(THEME, f), path.join(OUT, 'assets', f))
}

// 文章封面图：content/covers → site/assets/covers
const coversSrc = path.join(CONTENT, 'covers')
const coversOut = path.join(OUT, 'assets', 'covers')
if (fs.existsSync(coversOut)) fs.rmSync(coversOut, { recursive: true, force: true })
if (fs.existsSync(coversSrc)) fs.cpSync(coversSrc, coversOut, { recursive: true, force: true })

// 浏览器端渲染库（供站内编辑器实时预览用）
try {
  const markedUmd = path.join(ROOT, 'node_modules', 'marked', 'lib', 'marked.umd.js')
  const katexJs = path.join(ROOT, 'node_modules', 'katex', 'dist', 'katex.min.js')
  if (fs.existsSync(markedUmd)) fs.copyFileSync(markedUmd, path.join(OUT, 'assets', 'marked.umd.js'))
  if (fs.existsSync(katexJs)) fs.copyFileSync(katexJs, path.join(OUT, 'assets', 'katex', 'katex.min.js'))
} catch (e) { console.warn('浏览器渲染库复制失败:', e.message) }

// 首页：全部文章（随笔 + 笔记），置顶优先，其余按时间倒序；不显示栏目标题
const homeItems = [
  ...posts.map(i => ({ ...i, _type: 'post' })),
  ...notes.map(i => ({ ...i, _type: 'note' })),
].sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || String(b.date).localeCompare(String(a.date)))

const homeMain = homeItems.length
  ? homeItems.map(i => postEntry(i, '', i._type)).join('\n')
  : `<p class="empty">暂无文章</p>`

fs.writeFileSync(path.join(OUT, 'index.html'), layout({ pageTitle: '', base: '', main: homeMain, posts, notes, active: '首页' }))
fs.writeFileSync(path.join(OUT, 'posts.html'), renderList({ items: posts, base: '', type: 'post', heading: '随笔', posts, notes, active: '随笔' }))
fs.writeFileSync(path.join(OUT, 'notes.html'), renderList({ items: notes, base: '', type: 'note', heading: '笔记', posts, notes, active: '笔记' }))

// 站内创作页（知乎式）
const editorMain = `
<div class="editor-shell">
  <div class="editor-topbar">
    <button id="editor-new" class="editor-btn" type="button">新建</button>
    <button id="editor-save" class="editor-btn" type="button">保存草稿</button>
    <button id="editor-token" class="editor-btn" type="button">GitHub 设置</button>
    <span class="spacer"></span>
    <span id="editor-status" class="editor-status"></span>
  </div>
  <input id="editor-title" class="editor-title" type="text" placeholder="主标题" autocomplete="off">
  <input id="editor-subtitle" class="editor-subtitle" type="text" placeholder="副标题" autocomplete="off">
  <div class="editor-meta">
    <select id="editor-type">
      <option value="posts">随笔</option>
      <option value="notes">笔记</option>
    </select>
    <input id="editor-tags" type="text" placeholder="标签">
    <label class="editor-pin"><input id="editor-pinned" type="checkbox"> 置顶</label>
    <label class="editor-pin"><input id="editor-hide-date" type="checkbox"> 隐藏时间</label>
    <label class="editor-cover-btn"><input id="editor-cover" type="file" accept="image/*" hidden><span>封面</span></label>
    <span id="editor-cover-name" class="editor-cover-name"></span>
  </div>
  <div id="editor-cover-preview-wrap" class="editor-cover-preview-wrap" hidden>
    <img id="editor-cover-preview" alt="封面预览">
    <button id="editor-cover-clear" class="editor-cover-clear" type="button" title="移除封面">✕</button>
  </div>
  <div class="editor-tabs">
    <button id="tab-edit" class="editor-tab active" type="button">编辑</button>
    <button id="tab-preview" class="editor-tab" type="button">预览</button>
  </div>
  <div class="editor-toolbar" id="editor-toolbar">
    <button type="button" data-md="h2">H2</button>
    <button type="button" data-md="h3">H3</button>
    <button type="button" data-md="bold"><b>B</b></button>
    <button type="button" data-md="italic"><i>I</i></button>
    <button type="button" data-md="strike"><s>S</s></button>
    <button type="button" data-md="quote">引用</button>
    <button type="button" data-md="code">代码块</button>
    <button type="button" data-md="math">公式块</button>
    <button type="button" data-md="inlinemath">行内公式</button>
    <button type="button" data-md="link">链接</button>
    <button type="button" data-md="ul">列表</button>
    <button type="button" data-md="table">表格</button>
  </div>
  <div class="editor-panes">
    <textarea id="editor-body" placeholder="正文"></textarea>
    <div id="editor-preview" class="editor-preview" hidden></div>
  </div>
  <div class="editor-actions">
    <button id="editor-download" class="editor-btn" type="button">下载 .md</button>
    <button id="editor-publish" class="editor-btn primary" type="button">发布</button>
  </div>
</div>
<div class="editor-modal" id="editor-modal" hidden>
  <div class="editor-modal-box">
    <h3>GitHub Token 设置</h3>
    <p>发布需要 GitHub 的个人访问令牌（PAT）。令牌只保存在<strong>本机浏览器</strong>里，不会写进仓库。</p>
    <p>推荐在 GitHub 的 <a href="https://github.com/settings/tokens/new?scopes=repo&amp;description=blog-editor" target="_blank" rel="noopener">Personal access tokens</a> 页面生成一个，勾选 <code>repo</code> 权限（或细粒度令牌的 Contents 读写）。</p>
    <input id="editor-token-input" type="password" placeholder="ghp_..." autocomplete="off">
    <div class="row">
      <button id="editor-token-clear" class="editor-btn" type="button">清除</button>
      <button id="editor-token-close" class="editor-btn" type="button">取消</button>
      <button id="editor-token-save" class="editor-btn primary" type="button">保存</button>
    </div>
  </div>
</div>`

fs.writeFileSync(path.join(OUT, 'editor.html'), layout({
  pageTitle: '创作', base: '', main: editorMain, posts, notes, active: '创作',
  wide: true, hideHero: true,
  extraHead: '<link rel="stylesheet" href="assets/editor.css">',
  extraScripts: '<script src="assets/marked.umd.js"></script><script src="assets/katex/katex.min.js"></script><script src="assets/editor.js"></script>',
}))

function writeArticles(items, sub, base, type) {
  for (const item of items) {
    const p = dateParts(item.date)
    const tags = item.tags.map(t => `<a class="tag" href="${base}index.html?tag=${encodeURIComponent(t)}">${escapeHtml(t)}</a>`).join(' ')
    const cover = coverUrl(item, base)
    const main = `<article class="article-card">
  ${cover ? `<img class="article-cover" src="${escapeHtml(cover)}" alt="">` : ''}
  <h1>${escapeHtml(item.title)}</h1>
  ${item.subtitle ? `<div class="article-subtitle">${escapeHtml(item.subtitle)}</div>` : ''}
  <div class="article-meta">${item.hideDate ? '' : `<span>${escapeHtml(p.full)}</span> · `}<span>${escapeHtml(AUTHOR)}</span> ${tags ? '· ' + tags : ''}</div>
  <div class="article-content">${item.html}</div>
</article>
<div class="article-tools" data-path="content/${sub}/${escapeHtml(item.slug)}.md" data-pinned="${item.pinned ? '1' : '0'}" data-hide-date="${item.hideDate ? '1' : '0'}">
  <button id="pin-btn" class="tool-btn" type="button">${item.pinned ? '取消置顶' : '置顶'}</button>
  <button id="hide-date-btn" class="tool-btn" type="button">${item.hideDate ? '显示时间' : '隐藏时间'}</button>
  <button id="delete-btn" class="tool-btn danger" type="button">删除</button>
</div>
<p class="back"><a href="${base}${sub}.html">← 返回列表</a>　·　<a href="${base}editor.html?edit=${encodeURIComponent(sub)}/${encodeURIComponent(item.slug)}">编辑本文</a></p>`
    const html = layout({ pageTitle: item.title, base, main, posts, notes, active: type === 'post' ? '随笔' : '笔记' })
    fs.writeFileSync(path.join(OUT, sub, `${item.slug}.html`), html)
  }
}
writeArticles(posts, 'posts', '../', 'post')
writeArticles(notes, 'notes', '../', 'note')

// 搜索索引
const index = [...posts.map(i => ({ ...i, type: 'post', url: `posts/${encodeURIComponent(i.slug)}.html` })),
               ...notes.map(i => ({ ...i, type: 'note', url: `notes/${encodeURIComponent(i.slug)}.html` }))]
const searchData = index.map(i => ({
  title: i.title, url: i.url, date: i.date, tags: i.tags, type: i.type,
  text: stripMarkdown(i.body).slice(0, 3000),
}))
fs.writeFileSync(path.join(OUT, 'assets', 'search-index.js'), `window.SEARCH_INDEX = ${JSON.stringify(searchData)};\n`)

console.log(`构建完成：博客 ${posts.length} 篇，笔记 ${notes.length} 篇 → ${OUT}`)
