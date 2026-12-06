import { backupFormat, displayTitle, markdownFilename, mergeNotes, newNote, normalizeTag, notePath, parentFolder, previousStorageKeys, readLibrary, resolveWikiTarget, serializeLibrary, starterLibrary, storageKey, tagKey, uniqueTags, validFolderName, validTag } from './model.mjs?v=2'
import { createGraph, graphData } from './graph.mjs?v=2'
import { escapeHtml, renderMarkdown, wikiReferences } from './markdown.mjs'

function pageUrl(page, params = {}) {
  const url = new URL(page === 'home' ? './' : './' + page + '/', import.meta.url)
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value)
  return url.href
}

const icons = {
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  tag: '<path d="M20 13 13 20a2 2 0 0 1-3 0L3 13V4h9l8 6a2 2 0 0 1 0 3Z"/><circle cx="7.5" cy="8" r="1"/>',
  folder: '<path d="M3 19V5h6l2 3h10v11z"/>',
  'folder-plus': '<path d="M3 19V5h6l2 3h10v11zM12 11v5m-2.5-2.5h5"/>',
  network: '<path d="m6 7 11 2M5.5 9.5l4.8 7.3m7.9-5.7-5.3 6.1"/><circle cx="4.5" cy="7" r="2.5"/><circle cx="19" cy="9" r="2.5"/><circle cx="12" cy="19" r="2.5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  upload: '<path d="M12 15V3m-4 4 4-4 4 4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  file: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z"/><path d="M13 3v7h7M8 14h8m-8 3h6"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3m3 0-1 14H6L5 6m5 4v6m4-6v6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  pen: '<path d="m15 5 4 4M4 20l5-1L20 8l-4-4L5 15z"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  book: '<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1"/>',
  link: '<path d="m10 13 4-4m-6 6-1 1a4 4 0 0 1-5-5l4-4a4 4 0 0 1 6 0m0 4 1-1m1 1 1-1a4 4 0 0 1 6 5l-4 4a4 4 0 0 1-6 0"/>',
}
function svg(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'
}
function el(id) { return document.getElementById(id) }
function iconMarkup(name) { return '<span data-icon="' + name + '">' + svg(name) + '</span>' }
for (const item of document.querySelectorAll('[data-icon]')) item.innerHTML = svg(item.dataset.icon)

const mobile = matchMedia('(max-width: 720px)')
setupLibraryResizer()
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const titleInput = el('title')
const bodyInput = el('body')
const searchInput = el('search')
const searchScope = el('search-scope')
const dialog = el('dialog')
const markdownPreview = el('preview')
let page = document.body.dataset.page
const params = new URLSearchParams(location.search)
const graphOpen = page === 'graph'
let articleId = page === 'article' ? params.get('id') : null
let dirty = false
let editConflict = false
const autosaveKey = 'linjian.autosave'
const autosaveToggle = el('autosave-toggle')
let autosaveTimer
let composing = false
let openFolder = page === 'folder' ? params.get('path') ?? '' : ''
let mode = mobile.matches ? 'edit' : 'split'
const expandedFolders = new Set()
const selectedTag = page === 'tags' ? tagKey(params.get('tag')) : ''
searchInput.value = params.get('q') ?? ''
searchScope.value = params.get('scope') === 'title' ? 'title' : 'all'
let graphs
let articleGraph
let graphNotes = []
let dialogFolder = ''
let importing = false
const collator = new Intl.Collator('zh-CN', { numeric: true })
let loadError = false
let isNewLibrary = false
let library
try {
  autosaveToggle.checked = localStorage.getItem(autosaveKey) === 'on'
  const raw = localStorage.getItem(storageKey)
    ?? previousStorageKeys.map(key => localStorage.getItem(key)).find(value => value !== null)
  isNewLibrary = !raw
  library = raw ? readLibrary(raw) : starterLibrary()
} catch {
  loadError = true
  library = { notes: [], folders: [], folderDescriptions: Object.create(null), active: null }
}
if (!library.notes.some(note => note.id === library.active)) library.active = library.notes[0]?.id ?? null
let draftFolder = page === 'newarticle' && library.folders.includes(params.get('folder')) ? params.get('folder') : ''
if (page === 'tags') el('catalog-tags').parentElement.prepend(el('catalog-tags'))
expandFolderPath(openFolder || draftFolder || activeNote()?.folder)
function expandFolderPath(path) {
  if (!library.folders.includes(path)) return
  for (let folder = path; folder; folder = parentFolder(folder)) expandedFolders.add(folder)
}
function activeNote() {
  return library.notes.find(note => note.id === currentNoteId())
}
function currentNoteId() {
  return page === 'article' ? articleId : null
}
function updateNavigation() {
  document.body.dataset.page = page
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === page || (link.dataset.nav === 'home' && ['article', 'folder'].includes(page))) {
      link.setAttribute('aria-current', link.dataset.nav === page ? 'page' : 'location')
    } else link.removeAttribute('aria-current')
  }
  document.querySelector('.site-actions .new').href = pageUrl('newarticle', { folder: openFolder || (page === 'newarticle' ? draftFolder : '') })
}

function notify(message) { el('activity').textContent = message }
function save(nextLibrary = library) {
  const state = el('save-state')
  if (loadError) {
    state.classList.add('error')
    state.textContent = '无法保存到浏览器，请导出'
    return false
  }
  try {
    localStorage.setItem(storageKey, serializeLibrary(nextLibrary))
    return true
  } catch {
    state.classList.add('error')
    state.textContent = '保存失败，请导出'
    return false
  }
}
function noteButton(note, searchable = false) {
  const button = document.createElement('a')
  button.className = 'note-row'
  button.href = pageUrl('article', { id: note.id })
  button.title = notePath(note)
  if (note.id === currentNoteId()) button.setAttribute('aria-current', 'page')
  button.innerHTML = iconMarkup('file') + '<strong></strong>'
  button.querySelector('strong').textContent = displayTitle(note)
  if (searchable && note.folder) {
    const location = document.createElement('small')
    location.textContent = note.folder
    button.append(location)
  }
  return button
}
function folderTree(foldersByParent, notesByFolder, path = '') {
  const fragment = document.createDocumentFragment()
  for (const folder of foldersByParent.get(path) ?? []) {
    const group = document.createElement('div')
    group.className = 'folder-group'
    const line = document.createElement('div')
    line.className = 'folder-line'
    line.innerHTML = '<button class="icon folder-toggle" data-action="toggle-folder">' + iconMarkup('chevron') + '</button>'
      + '<a class="folder-row">' + iconMarkup('folder') + '<span class="folder-label"></span></a>'
      + '<button class="icon folder-more" data-action="folder-menu" title="文件夹操作">' + iconMarkup('more') + '</button>'
    const [toggle, open, more] = line.children
    const name = folder.split('/').at(-1)
    const expanded = expandedFolders.has(folder)
    toggle.dataset.path = more.dataset.path = folder
    open.href = pageUrl('folder', { path: folder })
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.setAttribute('aria-label', (expanded ? '收起' : '展开') + '「' + name + '」')
    toggle.title = toggle.getAttribute('aria-label')
    open.querySelector('.folder-label').textContent = name
    open.title = folder
    if (folder === openFolder && !graphOpen) open.setAttribute('aria-current', 'page')
    more.setAttribute('aria-label', name + '的文件夹操作')
    group.append(line)
    if (expanded) {
      const children = document.createElement('div')
      children.className = 'folder-children'
      children.append(folderTree(foldersByParent, notesByFolder, folder))
      if (!children.childNodes.length) {
        const empty = document.createElement('p')
        empty.className = 'folder-empty'
        empty.textContent = '空文件夹'
        children.append(empty)
      }
      group.append(children)
    }
    fragment.append(group)
  }
  for (const note of notesByFolder.get(path) ?? []) fragment.append(noteButton(note))
  return fragment
}
function tagsInLibrary() {
  const groups = new Map()
  for (const note of library.notes) {
    for (const label of note.tags) {
      const key = tagKey(label)
      if (!groups.has(key)) groups.set(key, { key, label, count: 0 })
      groups.get(key).count += 1
    }
  }
  return [...groups.values()].sort((a, b) => collator.compare(a.label, b.label))
}
function tagLink(label, key, count) {
  const link = document.createElement('a')
  link.className = 'tag-filter'
  link.href = pageUrl('tags', { tag: key })
  if (page === 'tags' && key === selectedTag) link.setAttribute('aria-current', 'page')
  link.innerHTML = '<span></span><small></small>'
  link.firstElementChild.textContent = label
  link.lastElementChild.textContent = count
  link.title = label
  return link
}
function refreshNoteTag(note) {
  const tags = note?.tags || []
  el('note-tags').replaceChildren(...tags.map(tag => {
    const chip = document.createElement('a')
    chip.className = 'note-tag'
    chip.href = pageUrl('tags', { tag: tagKey(tag) })
    chip.title = '查看标签「' + tag + '」下的笔记'
    chip.setAttribute('aria-label', chip.title)
    chip.innerHTML = iconMarkup('tag') + '<span></span>'
    chip.lastElementChild.textContent = tag
    return chip
  }))
  const edit = el('edit-tag')
  edit.innerHTML = iconMarkup(tags.length ? 'pen' : 'tag') + '<span>' + (tags.length ? '编辑标签' : '添加标签') + '</span>'
}
function refreshList() {
  const query = searchInput.value.trim().toLocaleLowerCase()
  const notes = [...library.notes].sort((a, b) => b.updated - a.updated)
  const tags = tagsInLibrary()
  el('notes-heading').textContent = query ? '搜索结果' : '全部笔记'
  el('note-count').textContent = notes.length
  const rows = el('notes')
  const searchBody = searchScope.value !== 'title'
  const matches = query ? notes.filter(note =>
    displayTitle(note).toLocaleLowerCase().includes(query)
    || (searchBody && note.body.toLocaleLowerCase().includes(query))) : notes
  if (query) {
    el('note-count').textContent = matches.length
    rows.replaceChildren(...matches.map(note => noteButton(note, true)))
  } else {
    const foldersByParent = new Map()
    const notesByFolder = new Map()
    for (const path of [...library.folders].sort(collator.compare)) {
      const parent = parentFolder(path)
      if (!foldersByParent.has(parent)) foldersByParent.set(parent, [])
      foldersByParent.get(parent).push(path)
    }
    for (const note of notes) {
      if (!notesByFolder.has(note.folder)) notesByFolder.set(note.folder, [])
      notesByFolder.get(note.folder).push(note)
    }
    rows.replaceChildren(folderTree(foldersByParent, notesByFolder))
  }
  if (!rows.childNodes.length) {
    const message = document.createElement('p')
    message.className = 'no-notes'
    message.textContent = query ? '没有匹配的笔记' : '还没有笔记'
    rows.append(message)
  }
  if (page === 'home' || page === 'tags') renderCatalog(matches, tags, query)
}

function renderCatalog(notes, tags, query) {
  const tagsPage = page === 'tags'
  const selected = tags.find(tag => tag.key === selectedTag)
  const matches = selectedTag ? notes.filter(note => note.tags.some(tag => tagKey(tag) === selectedTag)) : tagsPage ? notes.filter(note => note.tags.length) : notes
  el('catalog-title').textContent = tagsPage ? '标签' : '笔记库'
  el('catalog-summary').textContent = tagsPage ? tags.length + ' 个标签' : library.notes.length + ' 篇笔记 · ' + library.folders.length + ' 个文件夹'
  el('catalog-list-title').textContent = selectedTag ? '#' + (selected?.label ?? selectedTag) : tagsPage ? '已添加标签的笔记' : query ? '搜索结果' : '按最近更新'
  el('catalog-count').textContent = matches.length + ' 篇'
  el('all-tags').hidden = tagsPage
  el('tags-empty').hidden = !!tags.length
  el('tag-list').replaceChildren(...(tagsPage && tags.length ? [tagLink('全部', '', library.notes.filter(note => note.tags.length).length)] : []),
    ...tags.map(({ key, label, count }) => tagLink(label, key, count)))
  const list = el('catalog-notes')
  list.replaceChildren(...matches.map(note => {
    const row = document.createElement('article')
    row.className = 'catalog-row'
    const link = noteButton(note, true)
    const chips = document.createElement('div')
    chips.className = 'catalog-note-tags'
    chips.append(...note.tags.map(tag => tagLink('#' + tag, tagKey(tag), '')))
    row.append(link, chips)
    return row
  }))
  if (!matches.length) {
    const empty = document.createElement('p')
    empty.className = 'catalog-empty'
    empty.textContent = query || selectedTag ? '没有匹配的笔记。' : tagsPage ? '还没有添加标签的笔记。' : '还没有笔记。'
    list.append(empty)
  }
}

function getNoteLinks(note) {
  return wikiReferences(note.body).map(reference => resolveWikiTarget(library, reference, note)?.id)
}
function openGraphNote(id) {
  if (id !== currentNoteId()) selectNote(library.notes.find(note => note.id === id))
}
function refreshGraph() {
  if (!graphOpen) return
  const graph = graphData(library.notes, getNoteLinks, null, el('graph-isolates').checked)
  graphNotes = graph.notes
  el('graph-stats').textContent = graph.notes.length + ' 篇笔记 · ' + graph.edges.length + ' 条连接'
  el('graph-empty').hidden = !!graph.notes.length
  el('graph-empty').textContent = library.notes.length ? '没有符合当前条件的笔记。' : '新建笔记并添加链接后，就能在这里看到它们。'
  graphs ??= createGraph(el('graph-canvas'), openGraphNote)
  graphs.show(graph, null, displayTitle, notePath)
  refreshGraphList()
}
function refreshArticleGraph() {
  const panel = el('article-graph')
  const note = activeNote()
  panel.hidden = !note
  if (!note || !panel.open) {
    articleGraph?.hide()
    return
  }
  const graph = graphData(library.notes, getNoteLinks, note.id)
  const count = graph.notes.length - 1
  el('article-graph-count').textContent = count + ' 篇相关笔记'
  el('article-graph-empty').hidden = !!count
  el('article-graph-content').hidden = !count
  if (!count) {
    articleGraph?.hide()
    return
  }
  const related = graph.notes.slice().sort((a, b) => collator.compare(notePath(a), notePath(b)))
  for (const [direction, ids] of [['outgoing', graph.outgoing], ['incoming', graph.incoming]]) {
    const list = el('article-' + direction)
    list.replaceChildren(...related.filter(item => ids.has(item.id)).map(item => noteButton(item, true)))
    if (!ids.size) {
      const empty = document.createElement('p')
      empty.className = 'no-notes'
      empty.textContent = '暂无'
      list.append(empty)
    }
  }
  articleGraph ??= createGraph(el('article-graph-canvas'), openGraphNote)
  articleGraph.show(graph, note.id, displayTitle, notePath)
}
function refreshGraphList() {
  const query = el('graph-query').value.trim().toLocaleLowerCase()
  graphs?.filter(query)
  const matches = graphNotes.filter(note => notePath(note).toLocaleLowerCase().includes(query))
    .sort((a, b) => collator.compare(displayTitle(a), displayTitle(b)))
  const list = el('graph-notes')
  list.replaceChildren(...matches.map(note => noteButton(note, true)))
  if (!matches.length) {
    const message = document.createElement('p')
    message.className = 'no-notes'
    message.textContent = '没有匹配的笔记'
    list.append(message)
  }
}
function updatePreview() {
  if (!bodyInput.value.trim()) {
    const placeholder = document.createElement('p')
    placeholder.className = 'placeholder'
    placeholder.textContent = openFolder ? '这个文件夹还没有介绍。' : '写下内容后，这里会显示预览。'
    markdownPreview.replaceChildren(placeholder)
    return
  }
  markdownPreview.replaceChildren(renderMarkdown(bodyInput.value))
  const source = openFolder || page === 'newarticle' ? { folder: openFolder || draftFolder } : activeNote()
  for (const link of markdownPreview.querySelectorAll('a[data-note-link]')) {
    const target = resolveWikiTarget(library, link.dataset.noteLink, source)
    if (target?.type === 'article') link.href = pageUrl('article', { id: target.id })
    else if (target?.type === 'folder') link.href = pageUrl('folder', { path: target.path })
    else link.classList.add('missing-wiki-link')
  }
}
function refreshMeta(note) {
  el('breadcrumb').textContent = {
    graph: '关系图', tags: '标签', home: '笔记库', newarticle: draftFolder ? draftFolder + ' / 新建笔记' : '新建笔记',
    folder: openFolder || '文件夹', article: note ? notePath(note) : '笔记',
  }[page]
  if (page === 'article' && note) document.title = displayTitle(note) + ' · 墨页'
  if (openFolder) document.title = openFolder.split('/').at(-1) + ' · 墨页'
  if (!el('writing').hidden) {
    const characters = bodyInput.value.match(/\S/gu)?.length ?? 0
    el('characters').textContent = characters + ' 字'
  }
  const timestamp = note?.created ?? note?.updated
  const time = el('note-date')
  el('entry-info-label').textContent = openFolder ? '文件夹介绍' : note?.created != null ? '创建于 ' : '更新于 '
  el('entry-info').hidden = !openFolder && !note
  time.hidden = !!openFolder || timestamp == null
  if (!time.hidden) {
    time.dateTime = new Date(timestamp).toISOString()
    time.textContent = date.format(timestamp)
  }
}
function setMode(next) {
  mode = next
  el('panes').dataset.mode = mode
  for (const button of document.querySelectorAll('[data-mode][data-action]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  }
}
function render() {
  if (!dirty && openFolder && !library.folders.includes(openFolder)) openFolder = ''
  const note = activeNote()
  const showingFolder = !!openFolder
  const drafting = page === 'newarticle'
  const catalog = page === 'home' || page === 'tags'
  el('catalog').hidden = !catalog
  el('writing').hidden = (!note && !showingFolder && !drafting && !dirty) || graphOpen
  el('writing').setAttribute('aria-label', showingFolder ? '文件夹介绍' : '编辑笔记')
  el('empty').hidden = catalog || !el('writing').hidden || graphOpen
  el('empty-title').textContent = page === 'folder' ? '找不到这个文件夹' : '找不到这篇笔记'
  el('graph-page').hidden = !graphOpen
  document.querySelector('.move').hidden = showingFolder || !note || graphOpen
  document.querySelector('.delete').hidden = showingFolder || !note || graphOpen
  document.querySelector('.export').hidden = !(library.notes.length || library.folders.length)
  el('breadcrumb-icon').innerHTML = svg(graphOpen ? 'network' : showingFolder ? 'folder' : 'file')
  titleInput.setAttribute('aria-label', showingFolder ? '文件夹名称' : '笔记标题')
  titleInput.maxLength = showingFolder ? 100 : 160
  el('note-tag-tools').hidden = showingFolder || drafting
  titleInput.placeholder = showingFolder ? '文件夹名称' : drafting ? '新笔记标题' : '未命名笔记'
  if (!dirty) {
    titleInput.value = showingFolder ? folderName(openFolder) : note?.title ?? ''
    bodyInput.value = showingFolder ? library.folderDescriptions[openFolder] ?? '' : note?.body ?? ''
    bodyInput.scrollTop = 0
    markdownPreview.scrollTop = 0
  }
  bodyInput.setAttribute('aria-label', showingFolder ? '文件夹介绍正文' : 'Markdown 正文')
  bodyInput.placeholder = showingFolder ? '为这个文件夹写一段介绍…' : '写下你的想法…'
  refreshMeta(note)
  refreshNoteTag(note)
  refreshList()
  updatePreview()
  setMode(mode)
  updateNavigation()
  refreshGraph()
  refreshArticleGraph()
  refreshSaveState()
}
function showLibrary(open, focus = true) {
  el('library').classList.toggle('open', open)
  document.querySelector('.scrim').hidden = !open
  const toggle = document.querySelector('.mobile-toggle')
  toggle.setAttribute('aria-expanded', String(open))
  if (!mobile.matches) return
  if (open) document.querySelector('.close-library').focus()
  else if (focus) toggle.focus()
}
function setupLibraryResizer() {
  const handle = el('library-resizer')
  const sidebar = el('library')
  const workspace = sidebar.parentElement
  const storage = 'linjian.libraryWidth'
  const min = 180
  const max = () => Math.min(480, Math.floor(workspace.clientWidth * .42))
  const current = () => Math.round(sidebar.getBoundingClientRect().width)
  let drag
  let preferred
  try {
    const saved = Number(localStorage.getItem(storage))
    if (Number.isFinite(saved) && saved >= min) preferred = saved
  } catch {
    // Resizing still works when storage is disabled.
  }
  function applyWidth() {
    if (preferred === undefined) workspace.style.removeProperty('--library-width')
    else workspace.style.setProperty('--library-width', preferred + 'px')
    if (mobile.matches) return
    handle.setAttribute('aria-valuemax', String(max()))
    handle.setAttribute('aria-valuenow', String(current()))
  }
  function setWidth(width) {
    preferred = width === undefined ? undefined : Math.max(min, Math.min(max(), Math.round(width)))
    applyWidth()
  }
  function persist() {
    try {
      if (preferred === undefined) localStorage.removeItem(storage)
      else localStorage.setItem(storage, String(preferred))
    } catch {
      // The current page keeps the chosen width.
    }
  }
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return
    drag = { id: event.pointerId, x: event.clientX, width: current(), preferred }
    handle.setPointerCapture(event.pointerId)
    document.body.classList.add('library-resizing')
  })
  handle.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || mobile.matches) return
    setWidth(drag.width + event.clientX - drag.x)
  })
  handle.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return
    persist()
    drag = undefined
    document.body.classList.remove('library-resizing')
  })
  handle.addEventListener('lostpointercapture', event => {
    if (drag?.id !== event.pointerId) return
    preferred = drag.preferred
    drag = undefined
    document.body.classList.remove('library-resizing')
    applyWidth()
  })
  handle.addEventListener('keydown', event => {
    const widths = { ArrowLeft: current() - 16, ArrowRight: current() + 16, Home: min, End: max() }
    if (!Object.hasOwn(widths, event.key)) return
    event.preventDefault()
    setWidth(widths[event.key])
    persist()
  })
  handle.addEventListener('dblclick', () => {
    setWidth(undefined)
    persist()
  })
  window.addEventListener('resize', applyWidth)
  applyWidth()
}
function selectNote(note) {
  if (!note) return
  location.assign(pageUrl('article', { id: note.id }))
}
function warnUnsaved(event) {
  flushAutosave()
  if (!dirty) return
  event.preventDefault()
  event.returnValue = true
}
function setDirty(value) {
  dirty = value
  if (dirty) window.addEventListener('beforeunload', warnUnsaved)
  else {
    clearTimeout(autosaveTimer)
    editConflict = false
    window.removeEventListener('beforeunload', warnUnsaved)
  }
}
function refreshSaveState() {
  const state = el('save-state')
  state.classList.toggle('error', loadError || editConflict)
  if (loadError) state.textContent = '无法读取浏览器存储'
  else if (editConflict) state.textContent = '另一标签页已更改内容'
  else if (dirty) state.textContent = '有未保存的修改'
  else if (page === 'newarticle') state.textContent = '保存后创建笔记'
  else state.innerHTML = iconMarkup('check') + '<span>已保存</span>'
  const button = el('save-editor')
  button.hidden = el('writing').hidden
  button.textContent = page === 'newarticle' ? '保存笔记' : '保存'
  el('autosave-setting').hidden = button.hidden || page === 'newarticle'
}
function updateEditor() {
  const note = activeNote()
  const originalBody = openFolder ? library.folderDescriptions[openFolder] ?? '' : note?.body ?? ''
  const originalTitle = openFolder ? folderName(openFolder) : note?.title ?? ''
  setDirty(editConflict || bodyInput.value !== originalBody || titleInput.value !== originalTitle)
  refreshSaveState()
  el('activity').textContent = ''
  titleInput.removeAttribute('aria-invalid')
  refreshMeta(note)
  updatePreview()
  scheduleAutosave()
}
function canAutosave() {
  return autosaveToggle.checked && (openFolder || page === 'article') && dirty && !composing && !editConflict
}
function scheduleAutosave() {
  clearTimeout(autosaveTimer)
  if (canAutosave()) autosaveTimer = setTimeout(flushAutosave, 500)
}
function flushAutosave() {
  if (canAutosave()) saveEditor(true)
}
function titleError(message, automatic) {
  titleInput.setAttribute('aria-invalid', 'true')
  notify(message)
  if (!automatic) titleInput.focus()
}
function syncLibrary(latest) {
  if (dirty && openFolder) {
    editConflict ||= !latest.folders.includes(openFolder)
      || (library.folderDescriptions[openFolder] ?? '') !== (latest.folderDescriptions[openFolder] ?? '')
  } else if (dirty && page === 'article') {
    const current = activeNote()
    const next = latest.notes.find(note => note.id === articleId)
    editConflict ||= !next || current?.title !== next.title || current?.body !== next.body
  }
  library = latest
}
function saveEditor(automatic = false) {
  clearTimeout(autosaveTimer)
  if (el('writing').hidden) return
  const drafting = page === 'newarticle'
  if (loadError) {
    notify('浏览器存储不可用，请先复制未保存的内容。')
    return
  }
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) syncLibrary(readLibrary(raw))
  } catch {
    notify('无法读取最新的笔记，请先复制未保存的内容。')
    return
  }
  if (editConflict) {
    refreshSaveState()
    notify('另一标签页已更改此内容。请先复制当前修改，再刷新查看最新内容。')
    return
  }
  const note = activeNote()
  if (!drafting && !dirty) {
    render()
    notify('内容已保存。')
    return
  }
  let nextLibrary
  let created
  let nextFolder = openFolder
  if (openFolder) {
    if (!library.folders.includes(openFolder)) return notify('这个文件夹已不存在。')
    const name = titleInput.value.trim()
    const parent = parentFolder(openFolder)
    nextFolder = [parent, name].filter(Boolean).join('/')
    const error = folderNameError(name, nextFolder, openFolder)
    if (error) return titleError(error, automatic)
    const descriptions = Object.assign(Object.create(null), library.folderDescriptions)
    if (bodyInput.value) descriptions[openFolder] = bodyInput.value
    else delete descriptions[openFolder]
    nextLibrary = { ...library, folderDescriptions: descriptions }
    if (nextFolder !== openFolder) nextLibrary = renameInLibrary(nextLibrary, openFolder, nextFolder)
  } else {
    if (!drafting && !note) return notify('这篇笔记已不存在。')
    const title = titleInput.value === note?.title ? note.title : titleInput.value.trim()
    const folder = drafting ? draftFolder : note.folder
    const titleChanged = title !== note?.title
    if (titleChanged && !title) {
      return titleError('请先填写笔记标题。', automatic)
    }
    if (folder && !library.folders.includes(folder)) return notify('目标文件夹已不存在。')
    if (titleChanged && library.notes.some(other => other.id !== note?.id && other.folder === folder && other.title.trim() === title)) {
      return titleError('这个文件夹已有同名笔记，请修改标题。', automatic)
    }
    if (drafting) {
      created = newNote(title, bodyInput.value, folder)
      nextLibrary = { ...library, active: created.id, notes: [created, ...library.notes] }
    } else {
      const updated = { ...note, title, body: bodyInput.value, updated: Date.now() }
      nextLibrary = { ...library, active: note.id, notes: library.notes.map(item => item.id === note.id ? updated : item) }
    }
  }
  if (!save(nextLibrary)) {
    notify('保存失败，编辑内容还在当前页面。')
    return
  }
  library = nextLibrary
  if (nextFolder !== openFolder) finishFolderRename(openFolder, nextFolder)
  setDirty(false)
  titleInput.removeAttribute('aria-invalid')
  if (created) {
    page = 'article'
    articleId = created.id
    expandFolderPath(created.folder)
    history.replaceState(null, '', pageUrl('article', { id: articleId }))
  }
  if (automatic) {
    const savedNote = activeNote()
    const title = openFolder ? folderName(openFolder) : savedNote.title
    if (titleInput.value !== title) titleInput.value = title
    refreshSaveState()
    refreshMeta(savedNote)
    refreshList()
    updateNavigation()
    updatePreview()
    refreshArticleGraph()
    notify('')
    return
  }
  render()
  notify(openFolder ? '已保存文件夹介绍' : '已保存笔记')
}
function showDialog(title, contents) {
  dialog.innerHTML = '<header class="dialog-title"><h2 id="dialog-title">' + title + '</h2><button class="icon" data-action="close" aria-label="关闭">' + iconMarkup('x') + '</button></header>' + contents
  if (!dialog.open) dialog.showModal()
}
function showSyntaxGuide() {
  const examples = [
    ['强调与任务', '**重点**　*斜体*　~~删去~~\n- [ ] 检查复杂度'],
    ['公式', '$a_i$　行内公式\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$'],
    ['代码高亮', '```cpp line-numbers lines=2-3\nint main() {\n  return 0;\n}\n```'],
    ['合并单元格与 Tuack 表格', '::cute-table{tuack}\n\n| 组别 | 范围 | 约束 |\n| --- | :---: | ---: |\n| A | $n \\le 50$ | 有向图 |\n| ^ | $n \\le 100$ | < |'],
    ['对齐与引言', ':::align{center}\n题解概要\n:::\n\n:::epigraph[读书笔记]\n先写不变量，再处理边界。\n:::'],
    ['折叠框', ':::info[提示]{open}\n写出初始状态。\n:::\n\n:::warning[边界]\n别忘了空区间。\n:::'],
    ['B 站视频', '![视频讲解](bilibili:BV1xx411c7mD?p=2&t=10)'],
  ]
  showDialog('Markdown 语法速查', '<div class="syntax-examples">'
    + examples.map(([label, example]) => '<section><h3>' + label + '</h3><pre><code>' + escapeHtml(example) + '</code></pre></section>').join('')
    + '<p><a href="https://help.luogu.com.cn/rules/academic/handbook/markdown" target="_blank" rel="noopener noreferrer">查看洛谷 Markdown 手册</a></p></div>')
}

function editTagDialog() {
  const note = activeNote()
  if (!note) return
  const suggestions = tagsInLibrary()
  showDialog('编辑标签',
    '<form id="tag-form" class="dialog-form"><div id="draft-tags" class="draft-tags" aria-label="已添加的标签"></div>'
    + '<label for="tag-name">标签名称</label><div class="tag-input-row">'
    + '<input id="tag-name" name="tag" list="tag-suggestions" autocomplete="off" placeholder="例如：动态规划，背包">'
    + '<button class="button" type="submit">添加</button></div><datalist id="tag-suggestions"></datalist>'
    + '<p class="form-error" role="status"></p><div class="dialog-actions">'
    + '<button class="button" type="button" data-action="close">取消</button>'
    + '<button id="save-tags" class="primary" type="button">保存标签</button></div></form>')
  const form = el('tag-form')
  const input = form.elements.namedItem('tag')
  const error = form.querySelector('.form-error')
  const original = new Set(note.tags.map(tagKey))
  let draft = [...note.tags]
  function renderDraft() {
    el('draft-tags').replaceChildren(...draft.map((tag, index) => {
      const chip = document.createElement('button')
      chip.className = 'note-tag'
      chip.type = 'button'
      chip.innerHTML = '<span></span>' + iconMarkup('x')
      chip.firstElementChild.textContent = tag
      chip.setAttribute('aria-label', '移除标签「' + tag + '」')
      chip.addEventListener('click', () => {
        draft.splice(index, 1)
        renderDraft()
        input.focus()
      })
      return chip
    }))
    const existing = new Set(draft.map(tagKey))
    el('tag-suggestions').replaceChildren(...suggestions.filter(tag => !existing.has(tag.key)).map(({ label }) => {
      const option = document.createElement('option')
      option.value = label
      return option
    }))
  }
  function addDraft(required) {
    const values = input.value.split(/[,，、]/u).map(normalizeTag).filter(Boolean)
    if (!values.length) {
      error.textContent = required ? '请输入标签名称。' : ''
      return !required
    }
    if (values.some(tag => !validTag(tag))) {
      error.textContent = '每个标签最多 40 个字符。'
      return false
    }
    const labels = values.map(value => suggestions.find(tag => tag.key === tagKey(value))?.label || value)
    draft = uniqueTags([...draft, ...labels])
    input.value = ''
    error.textContent = ''
    renderDraft()
    input.focus()
    return true
  }
  form.addEventListener('submit', event => {
    event.preventDefault()
    addDraft(true)
  })
  el('save-tags').addEventListener('click', () => {
    if (!addDraft(false)) return
    const current = library.notes.find(item => item.id === note.id)
    dialog.close()
    if (!current) return
    const kept = new Set(draft.map(tagKey))
    const local = current.tags.filter(tag => !original.has(tagKey(tag)) || kept.has(tagKey(tag)))
    current.tags = uniqueTags([...local, ...draft.filter(tag => !original.has(tagKey(tag)))])
    save()
    refreshList()
    if (current.id === library.active) {
      refreshNoteTag(current)
      el('edit-tag').focus()
    }
    notify('标签已保存')
  })
  renderDraft()
  input.focus()
}

function folderMenu(path) {
  dialogFolder = path
  showDialog('文件夹操作', '<p class="dialog-context">' + escapeHtml(path) + '</p><div class="dialog-options">'
    + '<button class="button" data-action="new-in-folder">' + iconMarkup('plus') + '在此新建笔记</button>'
    + '<button class="button" data-action="new-subfolder">' + iconMarkup('folder-plus') + '新建子文件夹</button>'
    + '<button class="button" data-action="rename-folder">' + iconMarkup('pen') + '重命名</button>'
    + '<button class="button" data-action="move-folder">' + iconMarkup('folder') + '移动文件夹</button>'
    + '<button class="button" data-action="delete-folder">' + iconMarkup('trash') + '删除文件夹</button></div>')
}
function folderOptions(selected, excluded) {
  const folders = excluded ? library.folders.filter(path => !inFolder(path, excluded)) : library.folders
  return ['', ...[...folders].sort(collator.compare)].map(path =>
    '<option value="' + escapeHtml(path) + '"' + (path === selected ? ' selected' : '')
      + '>' + escapeHtml(path || '根目录') + '</option>').join('')
}
function folderName(path) {
  return path.slice(path.lastIndexOf('/') + 1)
}
function folderNameError(name, next, previous) {
  if (!validFolderName(name)) return '请输入有效的文件夹名称。'
  if (library.folders.some(folder => folder !== previous && folder.toLocaleLowerCase() === next.toLocaleLowerCase())) {
    return '此位置已有同名文件夹。'
  }
}
function renamedFolder(folder, path, next) {
  return inFolder(folder, path) ? next + folder.slice(path.length) : folder
}
function inFolder(folder, path) {
  return folder === path || folder.startsWith(path + '/')
}
function renameInLibrary(data, path, next) {
  const rewrite = folder => renamedFolder(folder, path, next)
  const descriptions = Object.create(null)
  for (const [folder, body] of Object.entries(data.folderDescriptions)) descriptions[rewrite(folder)] = body
  return {
    ...data, folders: data.folders.map(rewrite), folderDescriptions: descriptions,
    notes: data.notes.map(note => ({ ...note, folder: rewrite(note.folder) })),
  }
}
function finishFolderRename(path, next) {
  const currentPath = renamedFolder(openFolder, path, next)
  if (currentPath !== openFolder) {
    openFolder = currentPath
    history.replaceState(null, '', pageUrl('folder', { path: openFolder }))
  }
  if (page === 'newarticle' && inFolder(draftFolder, path)) {
    draftFolder = renamedFolder(draftFolder, path, next)
    history.replaceState(null, '', pageUrl('newarticle', { folder: draftFolder }))
  }
  const expanded = [...expandedFolders].map(folder => renamedFolder(folder, path, next))
  expandedFolders.clear()
  expanded.forEach(folder => expandedFolders.add(folder))
}
function folderForm(path, rename = false) {
  const initialName = rename ? folderName(path) : ''
  showDialog(rename ? '重命名文件夹' : '新建文件夹', '<form id="folder-form" class="dialog-form">'
    + '<label>文件夹名称<input name="name" required maxlength="100" value="' + escapeHtml(initialName) + '"></label>'
    + (rename ? '' : '<label>位置<select name="parent">' + folderOptions(path) + '</select></label>')
    + '<p class="form-error" role="status"></p><button class="primary" type="submit">' + (rename ? '保存' : '创建文件夹') + '</button></form>')
  const form = el('folder-form')
  const input = form.elements.namedItem('name')
  input.focus()
  input.select()
  form.addEventListener('submit', event => {
    event.preventDefault()
    const name = input.value.trim()
    const parent = rename ? parentFolder(path) : form.elements.namedItem('parent').value
    const next = [parent, name].filter(Boolean).join('/')
    const error = form.querySelector('.form-error')
    if (!refreshFolderData(error)) return
    if (parent && !library.folders.includes(parent)) {
      error.textContent = '此位置已不存在。'
      return
    }
    if (rename && !library.folders.includes(path)) {
      error.textContent = '这个文件夹已不存在。'
      return
    }
    if (rename && path === next) return dialog.close()
    const validation = folderNameError(name, next, rename ? path : undefined)
    if (validation) {
      error.textContent = validation
      return
    }
    if (rename) {
      if (dirty && openFolder && renamedFolder(openFolder, path, next) !== openFolder) {
        error.textContent = '请先保存当前文件夹的修改，再通过菜单重命名。'
        return
      }
      const renamed = renameInLibrary(library, path, next)
      if (!save(renamed)) {
        error.textContent = '无法保存文件夹名称，请重试。'
        return
      }
      library = renamed
      finishFolderRename(path, next)
    } else {
      const created = { ...library, folders: [...library.folders, next] }
      if (!save(created)) {
        error.textContent = '无法保存新文件夹，请重试。'
        return
      }
      library = created
    }
    searchInput.value = ''
    dialog.close()
    render()
    notify(rename ? '已重命名文件夹' : '已新建文件夹')
  })
}
function refreshFolderData(error) {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) syncLibrary(readLibrary(raw))
    return true
  } catch {
    error.textContent = '无法读取最新的文件夹，请稍后重试。'
    return false
  }
}
function deleteFolderDialog(path) {
  const isCurrentFolder = () => inFolder(openFolder, path) || inFolder(activeNote()?.folder ?? '', path)
    || (page === 'newarticle' && inFolder(draftFolder, path))
  const getContents = () => ({
    folders: library.folders.filter(folder => inFolder(folder, path)).sort(),
    notes: library.notes.filter(note => inFolder(note.folder, path)).map(note => note.id).sort(),
  })
  const contents = getContents()
  showDialog('删除文件夹？', '<p class="dialog-context">' + escapeHtml(path) + '</p>'
    + '<p>将删除此文件夹及其中的 ' + contents.notes.length + ' 篇笔记、'
    + Math.max(0, contents.folders.length - 1) + ' 个子文件夹和相关介绍。删除后无法撤销。'
    + (dirty && isCurrentFolder() ? '当前未保存的修改也会丢失。' : '') + '</p>'
    + '<form id="delete-folder-form" class="dialog-form"><p class="form-error" role="status"></p><div class="dialog-actions">'
    + '<button type="button" class="button" data-action="close">取消</button>'
    + '<button type="submit" class="button danger">确认删除</button></div></form>')
  const form = el('delete-folder-form')
  const error = form.querySelector('.form-error')
  form.querySelector('[data-action="close"]').focus()
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (!refreshFolderData(error)) return
    if (!library.folders.includes(path)) {
      error.textContent = '这个文件夹已不存在。'
      return
    }
    if (JSON.stringify(contents) !== JSON.stringify(getContents())) {
      deleteFolderDialog(path)
      el('delete-folder-form').querySelector('.form-error').textContent = '目录内容已变化，请重新确认。'
      return
    }
    const folders = library.folders.filter(folder => !inFolder(folder, path))
    const notes = library.notes.filter(note => !inFolder(note.folder, path))
    const folderDescriptions = Object.assign(Object.create(null), library.folderDescriptions)
    for (const folder of contents.folders) delete folderDescriptions[folder]
    const active = notes.some(note => note.id === library.active) ? library.active : notes[0]?.id ?? null
    const leavePage = isCurrentFolder()
    const next = { ...library, folders, notes, folderDescriptions, active }
    if (!save(next)) {
      error.textContent = '无法删除文件夹，请重试。'
      return
    }
    library = next
    for (const folder of contents.folders) expandedFolders.delete(folder)
    dialog.close()
    if (leavePage) {
      setDirty(false)
      location.replace(pageUrl('home'))
      return
    }
    render()
    notify('已删除文件夹「' + folderName(path) + '」')
  })
}
function moveFolderDialog(path) {
  showDialog('移动文件夹', '<p class="dialog-context">' + escapeHtml(path) + '</p>'
    + '<form id="move-folder-form" class="dialog-form"><label>移到<select name="folder">'
    + folderOptions(parentFolder(path), path) + '</select></label><p class="form-error" role="status"></p>'
    + '<button class="primary" type="submit">移动到此处</button></form>')
  const form = el('move-folder-form')
  const target = form.elements.namedItem('folder')
  const error = form.querySelector('.form-error')
  target.focus()
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (!refreshFolderData(error)) return
    const parent = target.value
    if (!library.folders.includes(path) || (parent && !library.folders.includes(parent))) {
      error.textContent = '源文件夹或目标文件夹已不存在。'
      return
    }
    if (inFolder(parent, path)) {
      error.textContent = '请选择该文件夹之外的位置。'
      return
    }
    const name = folderName(path)
    const next = parent ? parent + '/' + name : name
    if (next === path) return dialog.close()
    const validation = folderNameError(name, next, path)
    if (validation) {
      error.textContent = validation
      return
    }
    const moved = renameInLibrary(library, path, next)
    if (!save(moved)) {
      error.textContent = '无法移动文件夹，请重试。'
      return
    }
    library = moved
    finishFolderRename(path, next)
    expandFolderPath(parent)
    dialog.close()
    render()
    notify('已移动到「' + (parent || '根目录') + '」')
  })
}
function moveDialog() {
  const id = activeNote()?.id
  if (!id) return
  showDialog('移动笔记', '<form id="move-form" class="dialog-form"><label>移到<select name="folder">'
    + folderOptions(activeNote().folder) + '</select></label><p class="form-error" role="status"></p>'
    + '<button class="primary" type="submit">移动到此处</button></form>')
  const form = el('move-form')
  const location = form.elements.namedItem('folder')
  location.focus()
  form.addEventListener('submit', event => {
    event.preventDefault()
    const note = library.notes.find(note => note.id === id)
    if (!note) return dialog.close()
    const folder = location.value
    if (folder === note.folder) return dialog.close()
    if (folder && !library.folders.includes(folder)) {
      form.querySelector('.form-error').textContent = '此文件夹已不存在。'
      return
    }
    if (library.notes.some(other => other.folder === folder && displayTitle(other) === displayTitle(note))) {
      form.querySelector('.form-error').textContent = '目标文件夹已有同名笔记，请先改名。'
      return
    }
    note.folder = folder
    expandFolderPath(folder)
    save()
    dialog.close()
    render()
    notify('已移动到「' + (folder || '根目录') + '」')
  })
}

function download(name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const anchor = Object.assign(document.createElement('a'), { download: name, href: url })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  dialog.close()
  notify('已生成下载文件')
}
function readImportFile(file) {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(new Error('读取已取消'))
    reader.readAsText(file)
  })
}
async function importFiles(files) {
  const hasBackup = files.some(file => /\.json$/i.test(file.name))
  if (hasBackup && files.length !== 1) {
    notify('每次请选择一个 JSON 备份。普通文档可以批量选择。')
    return
  }
  const incoming = []
  const failed = []
  for (const file of files) {
    const extension = /\.(md|markdown|txt|html?|json)$/i
    const name = file.name
    if (!extension.test(name)) {
      failed.push(name + '（格式不支持）')
      continue
    }
    let text
    try {
      text = await readImportFile(file)
    } catch {
      failed.push(name + '（读取失败）')
      continue
    }
    if (!text.trim()) {
      failed.push(name + '（文件为空）')
      continue
    }
    if (hasBackup) {
      let backup
      try {
        backup = readLibrary(text)
      } catch {
        notify('导入已取消：' + name + '（备份格式无效）')
        return
      }
      confirmLibraryReplacement(backup)
      return
    }
    const body = /\.html?$/i.test(name) ? (/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(text)?.[1] ?? text) : text
    incoming.push(newNote(name.replace(extension, ''), body))
  }
  if (failed.length) {
    notify('导入已取消：' + failed.join('、'))
    return
  }
  const { notes } = mergeNotes([], incoming)
  confirmLibraryReplacement({ active: notes[0]?.id ?? null, folders: [], folderDescriptions: Object.create(null), notes })
}
function confirmLibraryReplacement(next) {
  const snapshot = localStorage.getItem(storageKey)
  const current = snapshot ? readLibrary(snapshot) : library
  notify('')
  showDialog('覆盖整个笔记库？', '<p>当前的 ' + current.notes.length + ' 篇笔记和 ' + current.folders.length
    + ' 个文件夹将被替换，包括文件夹介绍和标签。</p>'
    + '<p>导入后将有 ' + next.notes.length + ' 篇笔记和 ' + next.folders.length + ' 个文件夹。</p>'
    + (dirty ? '<p>当前未保存的编辑也会丢失。</p>' : '')
    + '<form id="replace-library-form" class="dialog-form"><p class="form-error" role="status"></p><div class="dialog-actions">'
    + '<button type="button" class="button" data-action="close">取消</button>'
    + '<button type="submit" class="button danger">确认覆盖</button></div></form>')
  const form = el('replace-library-form')
  const error = form.querySelector('.form-error')
  form.querySelector('[data-action="close"]').focus()
  form.addEventListener('submit', event => {
    event.preventDefault()
    try {
      if (localStorage.getItem(storageKey) !== snapshot) {
        confirmLibraryReplacement(next)
        el('replace-library-form').querySelector('.form-error').textContent = '笔记库已变化，请查看最新数量后重新确认。'
        return
      }
    } catch {
      error.textContent = '无法读取当前笔记库，导入未保存。'
      return
    }
    if (!save(next)) {
      error.textContent = '导入未保存。请检查浏览器存储后重试。'
      return
    }
    library = next
    setDirty(false)
    dialog.close()
    if (page !== 'home') {
      location.replace(pageUrl('home'))
      return
    }
    expandedFolders.clear()
    searchInput.value = ''
    history.replaceState(null, '', pageUrl('home'))
    render()
    notify('已覆盖笔记库，导入 ' + next.notes.length + ' 篇笔记、' + next.folders.length + ' 个文件夹。')
  })
}
function format(name) {
  const formats = {
    heading: ['## ', '', '标题'], bold: ['**', '**', '加粗文字'],
    italic: ['*', '*', '斜体文字'], list: ['- ', '', '列表项'], link: ['[', '](https://)', '链接文字'],
    math: ['$', '$', 'x^2 + y^2 = z^2'],
  }
  const [before, after, placeholder] = formats[name]
  const { selectionStart: start, selectionEnd: end } = bodyInput
  const selected = bodyInput.value.slice(start, end)
  const lineBreak = (name === 'heading' || name === 'list') && start > 0 && bodyInput.value[start - 1] !== '\n' ? '\n' : ''
  bodyInput.setRangeText(lineBreak + before + (selected || placeholder) + after, start, end, 'end')
  if (!selected) {
    const next = start + lineBreak.length + before.length
    bodyInput.setSelectionRange(next, next + placeholder.length)
  }
  bodyInput.focus()
  updateEditor()
}
function deleteNote() {
  const note = activeNote()
  if (!note) return
  const notes = library.notes.filter(item => item.id !== note.id)
  const active = [...notes].sort((a, b) => b.updated - a.updated)[0]?.id ?? null
  const next = { ...library, notes, active }
  if (!save(next)) return
  library = next
  setDirty(false)
  dialog.close()
  location.replace(pageUrl('home'))
}

document.addEventListener('click', event => {
  const missingLink = event.target.closest('#preview .missing-wiki-link')
  if (missingLink) {
    event.preventDefault()
    notify('找不到链接目标「' + missingLink.dataset.noteLink + '」。请检查名称或填写完整路径。')
    return
  }
  const target = event.target.closest('[data-action]')
  if (!target) return
  const actions = {
    library: () => showLibrary(!el('library').classList.contains('open')),
    'new-folder': () => folderForm(graphOpen ? '' : openFolder),
    'folder-menu': () => folderMenu(target.dataset.path),
    'toggle-folder': () => {
      const path = target.dataset.path
      if (expandedFolders.delete(path)) {
        for (const folder of expandedFolders) {
          if (folder.startsWith(path + '/')) expandedFolders.delete(folder)
        }
      } else expandedFolders.add(path)
      refreshList()
      const folderButton = [...el('notes').querySelectorAll('[data-action="toggle-folder"]')]
        .find(button => button.dataset.path === path)
      folderButton?.focus()
    },
    'new-in-folder': () => location.assign(pageUrl('newarticle', { folder: dialogFolder })),
    'new-subfolder': () => folderForm(dialogFolder),
    'rename-folder': () => folderForm(dialogFolder, true),
    'delete-folder': () => deleteFolderDialog(dialogFolder),
    'move-folder': () => moveFolderDialog(dialogFolder),
    move: moveDialog,
    'zoom-in': () => (graphOpen ? graphs : articleGraph)?.zoom(1.25),
    'zoom-out': () => (graphOpen ? graphs : articleGraph)?.zoom(.8),
    'fit-graph': () => (graphOpen ? graphs : articleGraph)?.fit(),
    'edit-tag': editTagDialog,
    'syntax-guide': showSyntaxGuide,
    mode: () => setMode(target.dataset.mode),
    'save-editor': () => saveEditor(),
    import: () => { if (!importing) el('files').click() },
    export: () => showDialog('导出笔记', '<div class="dialog-options">'
      + (page === 'article' && activeNote() ? '<button class="button" data-action="export-markdown">' + iconMarkup('file') + '当前笔记（.md）</button>' : '')
      + '<button class="button" data-action="export-backup">' + iconMarkup('database') + '全部笔记备份（.json）</button></div>'),
    'export-markdown': () => {
      const note = activeNote()
      if (note) download(markdownFilename(note), note.body, 'text/markdown;charset=utf-8')
    },
    'export-backup': () => download(backupFormat + '-' + new Date().toISOString().slice(0, 10) + '.json', serializeLibrary(library), 'application/json;charset=utf-8'),
    'confirm-delete': () => showDialog('删除这篇笔记？', '<p>确认删除后，笔记会从当前笔记库移除。' + (dirty ? '当前未保存的修改也会丢失。' : '') + '</p><div class="dialog-actions"><button class="button" data-action="close">取消</button><button class="button danger" data-action="delete">确认删除</button></div>'),
    delete: deleteNote,
    close: () => dialog.close(),
    format: () => format(target.dataset.format),
  }
  actions[target.dataset.action]?.()
})
for (const field of [titleInput, bodyInput]) {
  field.addEventListener('input', updateEditor)
  field.addEventListener('compositionstart', () => {
    composing = true
    clearTimeout(autosaveTimer)
  })
  field.addEventListener('compositionend', () => {
    composing = false
    updateEditor()
  })
}
autosaveToggle.addEventListener('change', () => {
  try {
    localStorage.setItem(autosaveKey, autosaveToggle.checked ? 'on' : 'off')
  } catch {
    autosaveToggle.checked = !autosaveToggle.checked
    notify('无法保存自动保存设置，请重试。')
  }
  scheduleAutosave()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushAutosave()
})
searchInput.addEventListener('input', refreshList)
searchScope.addEventListener('change', () => {
  refreshList()
  if (page === 'home' || page === 'tags') {
    history.replaceState(null, '', pageUrl(page, { ...searchParams(), tag: selectedTag }))
  }
})
function searchParams() {
  return { q: searchInput.value.trim(), scope: searchScope.value === 'title' ? 'title' : '' }
}
el('site-search').addEventListener('submit', event => {
  event.preventDefault()
  if (page === 'home' || page === 'tags') {
    history.replaceState(null, '', pageUrl(page, { ...searchParams(), tag: selectedTag }))
  } else location.assign(pageUrl('home', searchParams()))
})
el('graph-query').addEventListener('input', refreshGraphList)
el('graph-isolates').addEventListener('change', refreshGraph)
el('article-graph').addEventListener('toggle', event => {
  refreshArticleGraph()
  if (event.target.open && !event.target.hidden) event.target.scrollIntoView({ block: 'nearest' })
})
el('files').addEventListener('change', async event => {
  const input = event.target
  if (importing || !input.files.length) return
  importing = true
  if (mobile.matches) showLibrary(false, false)
  notify('正在读取文件…')
  try {
    await importFiles(Array.from(input.files))
  } catch {
    notify('导入失败，请重新选择文件。')
  } finally {
    input.value = ''
    importing = false
  }
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !dialog.open && el('library').classList.contains('open')) showLibrary(false)
  if (!(event.metaKey || event.ctrlKey)) return
  if (event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchInput.focus()
  }
  if (event.key.toLowerCase() === 's' && !dialog.open && !el('writing').hidden) {
    event.preventDefault()
    saveEditor()
  }
})
window.addEventListener('storage', event => {
  if (event.key === autosaveKey) {
    autosaveToggle.checked = event.newValue === 'on'
    scheduleAutosave()
    return
  }
  if (event.key !== storageKey || !event.newValue || loadError) return
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return
    syncLibrary(readLibrary(raw))
    if (dirty) {
      refreshList()
      refreshNoteTag(activeNote())
      refreshSaveState()
      updatePreview()
      refreshArticleGraph()
    } else render()
  } catch {
    notify('无法同步另一个标签页的更改')
  }
})
render()
if (loadError) notify('无法读取原有笔记，请保留当前浏览器的网站数据。')
else if (page === 'article' && activeNote() && articleId !== library.active) {
  library.active = articleId
  save()
} else if (isNewLibrary) save()
window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
