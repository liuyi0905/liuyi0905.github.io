export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

const labels = { info: '提示', success: '成功', warning: '注意', error: '错误' }
const containerHeader = /^ {0,3}(:{3,})(align|epigraph|info|success|warning|error)(?:\[(.*)\])?(?:\{(left|center|right|open)\})?[ \t]*\n/
const containerStart = /^ {0,3}:{3,}(?:align|epigraph|info|success|warning|error)(?=[\[\{\s]|$)/m

function endOfContainer(text, start, depth) {
  let index = start
  let codeFence
  for (const line of text.slice(start).split('\n')) {
    const fence = /^ {0,3}([\x60~])\1{2,}/.exec(line)
    if (codeFence) {
      if (fence?.[1] === codeFence[1] && fence[0].trim().length >= codeFence[0].trim().length
          && !line.slice(fence[0].length).trim()) codeFence = undefined
    } else if (fence) {
      codeFence = fence
    } else {
      const closing = /^ {0,3}(:{3,})[ \t]*$/.exec(line)
      if (closing?.[1].length === depth) return { start: index, end: Math.min(text.length, index + line.length + 1) }
    }
    index += line.length + 1
  }
}

const container = {
  name: 'luoguContainer',
  level: 'block',
  childTokens: ['contents', 'heading'],
  start: text => text.search(containerStart),
  tokenizer(text) {
    const header = containerHeader.exec(text)
    if (!header) return
    const [opening, colons, kind, title, option] = header
    if (kind === 'align' && !['left', 'center', 'right'].includes(option)) return
    const close = endOfContainer(text, opening.length, colons.length)
    if (!close) return
    const contents = text.slice(opening.length, close.start)
    return {
      type: 'luoguContainer', raw: text.slice(0, close.end), kind, option,
      contents: this.lexer.blockTokens(contents),
      heading: this.lexer.inline(title || labels[kind] || ''),
    }
  },
  renderer(token) {
    const body = this.parser.parse(token.contents)
    const heading = this.parser.parseInline(token.heading)
    if (token.kind === 'align') return '<div data-md-align="' + token.option + '">' + body + '</div>\n'
    if (token.kind === 'epigraph') {
      return '<figure data-md-epigraph><blockquote>' + body + '</blockquote>'
        + (heading ? '<figcaption>' + heading + '</figcaption>' : '') + '</figure>\n'
    }
    return '<details data-md-fold="' + token.kind + '"' + (token.option === 'open' ? ' open' : '') + '>'
      + '<summary>' + heading + '</summary>' + body + '</details>\n'
  },
}

const tuackHeader = /^ {0,3}::cute-table\{tuack\}[ \t]*\n(?:[ \t]*\n)*/
const tuackTable = {
  name: 'tuackTable',
  level: 'block',
  start: text => text.search(/^ {0,3}::cute-table\{tuack\}[ \t]*$/m),
  childTokens: ['tokens'],
  tokenizer(text) {
    const header = tuackHeader.exec(text)
    if (!header) return
    const table = this.lexer.tokenizer.table(text.slice(header[0].length))
    if (!table) return
    table.tuack = true
    return { type: 'tuackTable', raw: header[0] + table.raw, tokens: [table] }
  },
  renderer(token) {
    return this.parser.parse(token.tokens)
  },
}
export const luoguExtensions = [container, tuackTable]

function mergedCells(rows) {
  const regions = new Map()
  const grid = rows.map((row, y) => row.map((cell, x) => ({ cell, x, y })))
  for (const row of grid) {
    for (const item of row) {
      const { cell, x, y } = item
      const marker = cell.text.trim()
      const adjacent = marker === '^' ? grid[y - 1]?.[x] : marker === '<' ? row[x - 1] : undefined
      item.anchor = adjacent?.anchor || item
      if (!regions.has(item.anchor)) regions.set(item.anchor, { count: 0, right: x, bottom: y })
      const region = regions.get(item.anchor)
      region.count += 1
      region.right = Math.max(region.right, x)
      region.bottom = Math.max(region.bottom, y)
    }
  }
  return grid.map(row => row.flatMap(item => {
    const anchor = item.anchor
    const { count, right, bottom } = regions.get(anchor)
    const colspan = right - anchor.x + 1
    const rowspan = bottom - anchor.y + 1
    if (colspan * rowspan !== count) return [{ cell: item.cell, colspan: 1, rowspan: 1 }]
    return item === anchor ? [{ cell: item.cell, colspan, rowspan }] : []
  }))
}

function renderTable(token) {
  const [header, ...body] = mergedCells([token.header, ...token.rows])
  function renderRow(row) {
    return '<tr>' + row.map(({ cell, colspan, rowspan }) => {
      const tag = cell.header ? 'th' : 'td'
      const attributes = [
        cell.header && 'scope="col"',
        cell.align && 'align="' + cell.align + '"',
        colspan > 1 && 'colspan="' + colspan + '"',
        rowspan > 1 && 'rowspan="' + rowspan + '"',
      ].filter(Boolean).join(' ')
      return '<' + tag + (attributes ? ' ' + attributes : '') + '>'
        + this.parser.parseInline(cell.tokens) + '</' + tag + '>'
    }).join('') + '</tr>\n'
  }
  const headerRow = renderRow.call(this, header)
  const rows = body.map(renderRow, this).join('')
  const sharedSection = header.some(cell => cell.rowspan > 1)
  return '<table' + (token.tuack ? ' data-md-tuack' : '') + '>\n'
    + (sharedSection ? '<tbody>' + headerRow + rows + '</tbody>' : '<thead>' + headerRow + '</thead>' + (rows ? '<tbody>' + rows + '</tbody>' : ''))
    + '</table>\n'
}

function parseVideoReference(reference) {
  const match = /^(bv[a-z0-9]{10}|(?:av)?\d{1,20})(?:\?([a-z0-9=&_-]+))?$/i.exec(reference)
  if (!match) return
  const input = new URLSearchParams(match[2])
  const isBv = /^bv/i.test(match[1])
  const id = isBv ? 'BV' + match[1].slice(2) : match[1].replace(/^av/i, '')
  const page = (input.get('p') || input.get('page')) ?? ''
  const time = input.get('t') ?? ''
  return {
    id, isBv,
    page: /^[1-9]\d{0,5}$/.test(page) ? page : '1',
    time: /^\d{1,7}$/.test(time) ? time : '',
  }
}

export const luoguRenderer = {
  table: renderTable,
  code(token) {
    const info = escapeHtml(token.lang || '')
    return '<pre data-md-code="' + info + '"><code>' + escapeHtml(token.text) + '</code></pre>\n'
  },
  image(token) {
    if (!token.href.toLowerCase().startsWith('bilibili:')) return false
    const reference = token.href.slice('bilibili:'.length)
    if (!parseVideoReference(reference)) return '无效的 B 站视频编号'
    return '<span data-md-video="' + escapeHtml(reference) + '">' + escapeHtml(token.text || 'B 站视频') + '</span>'
  },
  link(token) {
    const match = /^luogu:\/\/(user|problem)\/([a-z0-9_-]+)\/?$/i.exec(token.href)
    if (!match) return false
    const href = 'https://www.luogu.com.cn/' + match[1].toLowerCase() + '/' + match[2]
    return '<a href="' + href + '">' + this.parser.parseInline(token.tokens) + '</a>'
  },
}

export function prepareVideo(placeholder) {
  const reference = parseVideoReference(placeholder.dataset.mdVideo)
  placeholder.removeAttribute('data-md-video')
  if (!reference) return
  const { id, isBv, page, time } = reference
  const title = placeholder.textContent.trim() || 'B 站视频'
  const video = new URL('https://www.bilibili.com/video/' + (isBv ? id : 'av' + id))
  const player = new URL('https://player.bilibili.com/player.html')
  player.searchParams.set(isBv ? 'bvid' : 'aid', id)
  player.searchParams.set('page', page)
  player.searchParams.set('autoplay', '0')
  video.searchParams.set('p', page)
  if (time) {
    player.searchParams.set('t', time)
    video.searchParams.set('t', time)
  }

  placeholder.className = 'bilibili-preview'
  const controls = document.createElement('span')
  controls.className = 'bilibili-controls'
  const caption = document.createElement('strong')
  caption.textContent = title
  const load = document.createElement('button')
  load.type = 'button'
  load.className = 'button'
  load.textContent = '加载视频'
  const link = document.createElement('a')
  link.textContent = '在 B 站打开'
  link.href = video.href
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  controls.append(caption, load, link)
  placeholder.replaceChildren(controls)
  load.addEventListener('click', () => {
    if (placeholder.querySelector('iframe')) return
    const frame = document.createElement('iframe')
    frame.title = title
    frame.src = player.href
    frame.referrerPolicy = 'strict-origin'
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
    frame.setAttribute('allowfullscreen', '')
    placeholder.append(frame)
    load.remove()
  })
}
