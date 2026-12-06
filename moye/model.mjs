export const storageKey = 'linjian.notes.v4'
export const previousStorageKeys = ['linjian.notes.v3', 'linjian.notes.v2', 'linjian.notes.v1']
export const backupFormat = 'linjian-notes'

export function newNote(title = '', body = '', folder = '') {
  const created = Date.now()
  return { id: crypto.randomUUID(), title, body, folder, tags: [], created, updated: created }
}

export function displayTitle(note) {
  return note.title.trim() || '未命名笔记'
}

export function markdownFilename(note) {
  const title = displayTitle(note).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/[. ]+$/, '')
  const name = title || '笔记'
  return (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? '笔记 ' + name : name) + '.md'
}

function isNote(note) {
  return !!note && typeof note.id === 'string' && note.id.length > 0
    && typeof note.title === 'string' && typeof note.body === 'string'
    && Number.isFinite(note.updated) && Math.abs(note.updated) <= 8.64e15
}

export function validFolderName(name) {
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 100
    && name !== '.' && name !== '..' && !/[\\/\[\]#|\u0000-\u001f]/.test(name)
}

export function parentFolder(path) {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}

export function notePath(note) {
  const title = displayTitle(note)
  return note.folder ? note.folder + '/' + title : title
}

export function findNote(notes, reference, source) {
  const trimmed = reference.trim()
  const target = trimmed.replace(/^\//, '')
  const qualified = trimmed.startsWith('/') || target.includes('/')
  const resolve = name => {
    if (qualified) return notes.find(note => notePath(note) === name)
    const matches = notes.filter(note => displayTitle(note) === name)
    return matches.find(note => note.folder === source?.folder) ?? (matches.length === 1 ? matches[0] : undefined)
  }
  return target ? resolve(target) ?? resolve(target.replace(/\.md$/i, '')) : undefined
}

export function resolveWikiTarget(library, reference, source) {
  const text = reference.split('#', 1)[0].trim()
  const folderOnly = text.endsWith('/')
  const note = folderOnly ? undefined : findNote(library.notes, text, source)
  if (note) return { type: 'article', id: note.id }
  const path = text.replace(/^\//, '').replace(/\/$/, '')
  if (!path) return
  if (text.startsWith('/') || path.includes('/')) {
    if (library.folders.includes(path)) return { type: 'folder', path }
    return
  }
  const local = [source?.folder, path].filter(Boolean).join('/')
  if (library.folders.includes(local)) return { type: 'folder', path: local }
  const matches = library.folders.filter(folder => folder.split('/').pop() === path)
  if (matches.length === 1) return { type: 'folder', path: matches[0] }
}

export function normalizeTag(value) {
  return value.normalize('NFC').trim().replace(/^#+/, '').trim().replace(/ +/g, ' ')
}

export function validTag(value) {
  return typeof value === 'string' && value === normalizeTag(value) && value.length <= 40
    && !/[\u0000-\u001f\u007f]/.test(value)
}

export function tagKey(value) {
  return value?.toLowerCase() || ''
}

export function uniqueTags(tags) {
  const values = new Map()
  for (const tag of tags) {
    if (!values.has(tagKey(tag))) values.set(tagKey(tag), tag)
  }
  return [...values.values()]
}

export function readLibrary(serialized) {
  const value = JSON.parse(serialized)
  if (!value || value.format !== backupFormat || ![1, 2, 3, 4].includes(value.version)
      || !Array.isArray(value.notes) || !value.notes.every(isNote)
      || new Set(value.notes.map(note => note.id)).size !== value.notes.length) {
    throw new Error('备份格式无法识别')
  }
  const folders = value.version === 1 ? [] : value.folders
  if (!Array.isArray(folders) || !folders.every(path => typeof path === 'string' && path.split('/').every(validFolderName))
      || new Set(folders).size !== folders.length) throw new Error('备份的文件夹结构无法识别')
  const known = new Set(['', ...folders])
  if (folders.some(path => !known.has(parentFolder(path)))
      || (value.version >= 2 && value.notes.some(note => !known.has(note.folder)))) {
    throw new Error('备份中有缺失的文件夹')
  }
  const tagsOf = note => value.version === 4 ? note.tags : value.version === 3 && note.tag ? [note.tag] : []
  if (value.notes.some(note => {
    const tags = tagsOf(note)
    return !Array.isArray(tags) || !tags.every(tag => validTag(tag) && tag)
  })) throw new Error('备份包含无效标签')
  const descriptions = value.folderDescriptions ?? {}
  if (typeof descriptions !== 'object' || Array.isArray(descriptions)
      || Object.entries(descriptions).some(([path, body]) => !path || !known.has(path) || typeof body !== 'string')) {
    throw new Error('备份包含无效的文件夹介绍')
  }
  return {
    active: typeof value.active === 'string' ? value.active : null,
    folders,
    folderDescriptions: Object.assign(Object.create(null), descriptions),
    notes: value.notes.map(note => {
      const { id, title, body, created, updated, folder } = note
      return {
        id, title, body, updated, folder: value.version === 1 ? '' : folder, tags: uniqueTags(tagsOf(note)),
        created: Number.isFinite(created) && Math.abs(created) <= 8.64e15 ? created : null,
      }
    }),
  }
}

export function serializeLibrary(library) {
  return JSON.stringify({ format: backupFormat, version: 4, ...library }, null, 2)
}

export function mergeNotes(notes, incoming) {
  const result = notes.map(note => ({ ...note }))
  const ids = new Set(notes.map(note => note.id))
  const titles = new Map()
  function indexNote(note) {
    const path = JSON.stringify([note.folder, displayTitle(note)])
    if (!titles.has(path)) titles.set(path, new Map())
    if (!titles.get(path).has(note.body)) titles.get(path).set(note.body, note)
  }
  for (const note of result) indexNote(note)
  const added = []
  let updatedTags = 0
  for (const note of incoming) {
    const base = displayTitle(note)
    const copy = { ...note, title: base }
    const bodiesAt = title => titles.get(JSON.stringify([note.folder, title]))
    let suffix = 2
    while (bodiesAt(copy.title) && !bodiesAt(copy.title).has(note.body)) {
      copy.title = base + ' (' + suffix++ + ')'
    }
    const identical = bodiesAt(copy.title)?.get(note.body)
    if (identical) {
      const tags = uniqueTags([...identical.tags, ...copy.tags])
      updatedTags += tags.length - identical.tags.length
      identical.tags = tags
      continue
    }
    if (ids.has(copy.id)) copy.id = crypto.randomUUID()
    ids.add(copy.id)
    indexNote(copy)
    result.push(copy)
    added.push(copy)
  }
  return { notes: result, added, updatedTags }
}

export function starterLibrary() {
  const intro = newNote('欢迎来到墨页', [
    '# 欢迎来到墨页',
    '',
    '这是你的 Markdown 笔记空间。直接在左边写下想法，右边会同步显示排版后的内容。',
    '',
    '## 试着写一段',
    '',
    '- 用 **粗体** 标出重点',
    '- 用列表整理思路',
    '- 用 [[写作清单]] 链接到另一篇笔记',
    '',
    '> 好想法值得及时记下来。',
    '',
    '用「导入文件」打开已有的 Markdown，用右上角的「导出」下载当前笔记或备份整个笔记库。',
  ].join('\n'))
  const list = newNote('写作清单', '## 本周\n\n- [ ] 写下一个新的想法\n- [ ] 整理一篇旧笔记\n\n[[欢迎来到墨页]]')
  list.updated -= 86400000
  list.created = list.updated
  return { active: intro.id, folders: ['随手记'], folderDescriptions: Object.create(null), notes: [intro, { ...list, folder: '随手记' }] }
}
