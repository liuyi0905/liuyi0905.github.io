import { escapeHtml, luoguExtensions, luoguRenderer, prepareVideo } from './luogu-markdown.mjs'
import { prepareCode } from './code-preview.mjs'

export { escapeHtml }

const inlineFormula = /^\$(?![\s$])((?:\\[^\n]|[^\\$\n])+?)\$(?![\d$])/u
const inlineDollars = /^\$\$(?!\$)((?:\\[^\n]|[^\\$\n])+?)\$\$(?!\$)/
const inlineParentheses = /^\\\(((?:\\(?!\))[^\n]|[^\\\n])*?)\\\)/
const displayDollars = /^ {0,3}\$\$(?!\$)((?:\\[\s\S]|[^\\])*?)\$\$(?!\$)[ \t]*(?:\r?\n|$)/
const displayBrackets = /^ {0,3}\\\[((?:\\(?!\])[\s\S]|[^\\])*?)\\\][ \t]*(?:\r?\n|$)/

function formula(match, type, display = false) {
  const expression = match?.[1].trim()
  if (!expression) return
  return { type, raw: match[0], expression, display }
}
function mathPlaceholder(token) {
  const tag = token.type === 'mathBlock' ? 'div' : 'span'
  return '<' + tag + ' data-formula="' + escapeHtml(token.expression) + '"' + (token.display ? ' data-math-display' : '') + '>'
    + escapeHtml(token.raw.trim()) + '</' + tag + '>'
}

const parser = new window.marked.Marked({
  renderer: luoguRenderer,
  extensions: [...luoguExtensions, {
    name: 'wikilink',
    level: 'inline',
    start: text => text.indexOf('[['),
    tokenizer(text) {
      const match = /^\[\[([^\[\]\n|]+?)(?:\|([^\[\]\n]+?))?\]\]/.exec(text)
      if (!match) return
      return { type: 'wikilink', raw: match[0], target: match[1].trim(), label: match[2]?.trim() }
    },
    renderer(token) {
      return '<a href="#" data-note-link="' + escapeHtml(token.target) + '">' + escapeHtml(token.label || token.target) + '</a>'
    },
  }, {
    name: 'mathBlock',
    level: 'block',
    start: text => text.search(/^ {0,3}(?:\$\$(?!\$)|\\\[)/m),
    tokenizer(text) {
      return formula(displayDollars.exec(text) ?? displayBrackets.exec(text), 'mathBlock', true)
    },
    renderer: mathPlaceholder,
  }, {
    name: 'mathInline',
    level: 'inline',
    start: text => text.search(/\$|\\\(/),
    tokenizer(text) {
      const display = inlineDollars.exec(text)
      if (display) return formula(display, 'mathInline', true)
      const match = inlineFormula.exec(text) ?? inlineParentheses.exec(text)
      if (match?.[0].startsWith('$') && /\s$/u.test(match[1])) return
      return formula(match, 'mathInline')
    },
    renderer: mathPlaceholder,
  }],
})

const allowedTags = [
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup', 'dd', 'del',
  'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 's', 'samp',
  'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
  'time', 'tr', 'u', 'ul', 'var', 'wbr',
]
const allowedAttributes = [
  'align', 'alt', 'checked', 'colspan', 'data-formula', 'data-math-display', 'data-note-link', 'datetime', 'disabled', 'height',
  'data-md-align', 'data-md-code', 'data-md-epigraph', 'data-md-fold', 'data-md-tuack', 'data-md-video',
  'href', 'open', 'reversed', 'rowspan', 'scope', 'src', 'start', 'title', 'type', 'value', 'width',
]

export function renderMarkdown(markdown) {
  const fragment = window.DOMPurify.sanitize(parser.parse(markdown), {
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: allowedAttributes, RETURN_DOM_FRAGMENT: true,
  })
  for (const input of fragment.querySelectorAll('input')) {
    if (input.type === 'checkbox') input.disabled = true
    else input.remove()
  }
  for (const link of fragment.querySelectorAll('a[href]:not([data-note-link])')) {
    if (!link.getAttribute('href').startsWith('#')) {
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    }
  }
  for (const item of fragment.querySelectorAll('div[data-formula], span[data-formula]')) {
    try {
      window.katex.render(item.dataset.formula, item, {
        displayMode: item.hasAttribute('data-math-display'), throwOnError: false, trust: false, maxExpand: 500, maxSize: 18,
      })
    } catch {
      item.classList.add('formula-error')
    }
    item.removeAttribute('data-formula')
  }
  for (const block of fragment.querySelectorAll('pre[data-md-code]')) prepareCode(block)
  for (const video of fragment.querySelectorAll('span[data-md-video]')) prepareVideo(video)
  return fragment
}

export function wikiReferences(markdown) {
  const references = []
  parser.walkTokens(parser.lexer(markdown), token => {
    if (token.type === 'wikilink') references.push(token.target.split('#', 1)[0].trim())
  })
  return references
}
