import hljs from './vendor/highlight.mjs'

const names = { c: 'C', cpp: 'C++', 'c++': 'C++', csharp: 'C#', pascal: 'Pascal', plaintext: '纯文本' }
const codeOption = /^(?:line-numbers|lines=)/

function lineRanges(argumentsList) {
  return argumentsList.filter(value => value.startsWith('lines='))
    .flatMap(value => value.slice('lines='.length).split(','))
    .flatMap(value => {
      const match = /^([1-9]\d*)(?:-([1-9]\d*))?$/.exec(value)
      if (!match) return []
      const start = Number(match[1])
      const end = match[2] ? Number(match[2]) : start
      return start <= end ? [[start, end]] : []
    })
}

export function prepareCode(block) {
  const code = block.querySelector('code')
  if (!code) return
  const source = code.textContent
  const argumentsList = block.dataset.mdCode.trim().split(/\s+/).filter(Boolean)
  const language = argumentsList.find(value => !codeOption.test(value))?.toLowerCase() || 'cpp'
  const numbered = argumentsList.includes('line-numbers')
  const ranges = lineRanges(argumentsList)
  const count = source.split('\n').length

  if (hljs.getLanguage(language)) {
    const highlighted = hljs.highlight(source, { language, ignoreIllegals: true }).value
    code.replaceChildren(window.DOMPurify.sanitize(highlighted, {
      ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'], ALLOW_DATA_ATTR: false, RETURN_DOM_FRAGMENT: true,
    }))
  }
  block.className = 'code-content'
  block.removeAttribute('data-md-code')

  const card = document.createElement('figure')
  card.className = 'code-card'
  const header = document.createElement('figcaption')
  const caption = document.createElement('span')
  caption.textContent = names[language] || language
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.className = 'code-copy'
  copy.textContent = '复制代码'
  const status = document.createElement('span')
  status.setAttribute('role', 'status')
  status.className = 'code-copy-status'
  header.append(caption, status, copy)

  const body = document.createElement('div')
  body.className = 'code-body'
  const lines = document.createElement('div')
  lines.className = 'code-line-backdrop'
  lines.setAttribute('aria-hidden', 'true')
  for (let index = 0; index < count; index += 1) {
    if (!ranges.some(([from, to]) => index + 1 >= from && index + 1 <= to)) continue
    const line = document.createElement('span')
    line.className = 'code-line-highlight'
    line.dataset.line = String(index + 1)
    line.style.setProperty('--line-index', index)
    lines.append(line)
  }
  body.append(lines)
  if (numbered) {
    const numbers = document.createElement('span')
    numbers.className = 'code-numbers'
    numbers.setAttribute('aria-hidden', 'true')
    numbers.textContent = Array.from({ length: count }, (_, index) => index + 1).join('\n')
    body.append(numbers)
  }
  const scroll = document.createElement('div')
  scroll.className = 'code-scroll'
  scroll.tabIndex = 0
  block.replaceWith(card)
  scroll.append(block)
  body.append(scroll)
  card.append(header, body)
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(source)
      status.textContent = '已复制'
    } catch {
      status.textContent = '无法复制'
    }
  })
}
