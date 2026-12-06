export function graphData(notes, getLinks, focusId = null, showIsolates = true) {
  const edges = []
  const neighbors = new Map(notes.map(note => [note.id, new Set()]))
  const outgoing = new Set()
  const incoming = new Set()
  for (const note of notes) {
    for (const target of getLinks(note)) {
      if (target === note.id || !neighbors.has(target)) continue
      if (note.id === focusId) outgoing.add(target)
      if (target === focusId) incoming.add(note.id)
      if (neighbors.get(note.id).has(target)) continue
      neighbors.get(note.id).add(target)
      neighbors.get(target).add(note.id)
      edges.push([note.id, target])
    }
  }

  const nearby = neighbors.get(focusId)
  const visible = notes.filter(note => nearby
    ? note.id === focusId || nearby.has(note.id)
    : showIsolates || neighbors.get(note.id).size > 0)
  const ids = new Set(visible.map(note => note.id))
  return { notes: visible, edges: edges.filter(edge => edge.every(id => ids.has(id))), neighbors, outgoing, incoming }
}

export function createGraph(canvas, onOpen) {
  const ctx = canvas.getContext('2d')
  const view = { x: 0, y: 0, scale: 1 }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let nodes = []
  let links = []
  let width = 0
  let height = 0
  let resolution = 1
  let temperature = 0
  let raf = 0
  let drag
  let hover
  let query = ''
  let activeId
  let running = false
  let needsFit = false

  const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
  function position(event) {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  function world(point) {
    return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale }
  }
  function hit(point) {
    const { x, y } = world(point)
    return nodes.findLast(node => Math.hypot(node.x - x, node.y - y) < node.radius + 6 / view.scale)
  }
  function requestDraw() {
    if (running && !raf) raf = requestAnimationFrame(frame)
  }
  function resize() {
    const size = canvas.getBoundingClientRect()
    const ratio = window.devicePixelRatio || 1
    if (!size.width || !size.height) return
    if (size.width === width && size.height === height && ratio === resolution) return
    view.x += (size.width - width) / 2
    view.y += (size.height - height) / 2
    width = size.width
    height = size.height
    resolution = ratio
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    requestDraw()
  }
  function fit() {
    if (!nodes.length || !width || !height) return
    let x = Infinity
    let y = Infinity
    let right = -Infinity
    let bottom = -Infinity
    for (const node of nodes) {
      x = Math.min(x, node.x)
      y = Math.min(y, node.y)
      right = Math.max(right, node.x)
      bottom = Math.max(bottom, node.y)
    }
    view.scale = clamp(Math.min((width - 100) / (right - x + 80), (height - 90) / (bottom - y + 80)), .08, 1.35)
    view.x = width / 2 - (x + right) * view.scale / 2
    view.y = height / 2 - (y + bottom) * view.scale / 2
    requestDraw()
  }
  function zoom(amount, anchor = { x: width / 2, y: height / 2 }) {
    const point = world(anchor)
    view.scale = clamp(view.scale * amount, .08, 5)
    view.x = anchor.x - point.x * view.scale
    view.y = anchor.y - point.y * view.scale
    requestDraw()
  }

  function tick() {
    const cells = new Map()
    const cell = 110
    for (const node of nodes) {
      const col = Math.floor(node.x / cell)
      const row = Math.floor(node.y / cell)
      for (let x = col - 1; x <= col + 1; x++) {
        for (let y = row - 1; y <= row + 1; y++) {
          const bucket = cells.get(x + ',' + y) ?? []
          for (const other of bucket) {
            const dx = node.x - other.x || .01
            const dy = node.y - other.y || .01
            const force = temperature * Math.min(.95, 550 / (dx * dx + dy * dy))
            node.vx += dx * force
            node.vy += dy * force
            other.vx -= dx * force
            other.vy -= dy * force
          }
        }
      }
      const key = col + ',' + row
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(node)
    }
    for (const [a, b] of links) {
      const x = b.x - a.x
      const y = b.y - a.y
      const distance = Math.hypot(x, y) || 1
      const force = (distance - 105) / distance * .035 * temperature
      a.vx += x * force
      a.vy += y * force
      b.vx -= x * force
      b.vy -= y * force
    }
    for (const node of nodes) {
      node.vx = (node.vx - node.x * .0035 * temperature) * .68
      node.vy = (node.vy - node.y * .0035 * temperature) * .68
      if (drag?.node === node) continue
      node.x += node.vx
      node.y += node.vy
    }
    temperature *= .945
  }
  function frame() {
    raf = 0
    if (!ctx || !width || !height || !running) return
    if (temperature > .015) tick()
    if (needsFit && temperature <= .015) {
      needsFit = false
      fit()
    }
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.translate(view.x, view.y)
    ctx.scale(view.scale, view.scale)
    const matching = node => !query || node.path.includes(query)
    const related = node => !hover || node === hover || hover.neighbors.has(node.id)
    for (const [a, b] of links) {
      ctx.strokeStyle = related(a) && related(b) && (matching(a) || matching(b))
        ? (hover ? '#d0ccef' : '#aaa6cb') : '#5a5874'
      ctx.lineWidth = 1 / view.scale
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    const labelSize = 12 / view.scale
    ctx.font = '500 ' + labelSize + 'px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (const node of nodes) {
      const highlighted = related(node) && matching(node)
      ctx.fillStyle = highlighted ? node.color : '#797694'
      ctx.beginPath()
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2)
      ctx.fill()
      if (node === hover || node.id === activeId) {
        ctx.strokeStyle = '#f6f1fd'
        ctx.lineWidth = 1.2 / view.scale
        ctx.beginPath()
        ctx.arc(node.x, node.y, node.radius + 3 / view.scale, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (node === hover || node.id === activeId || (highlighted && (nodes.length < 24 || view.scale > .7))) {
        ctx.fillStyle = highlighted ? '#f1eef9' : '#b3acc8'
        ctx.fillText(node.label, node.x, node.y + node.radius + 5 / view.scale, 145 / view.scale)
      }
    }
    if (temperature > .015) requestDraw()
  }
  new ResizeObserver(resize).observe(canvas)
  canvas.addEventListener('wheel', event => {
    event.preventDefault()
    needsFit = false
    zoom(Math.exp(-clamp(event.deltaY, -160, 160) * .002), position(event))
  }, { passive: false })
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    const point = position(event)
    drag = { start: point, last: point, node: hit(point), moved: false }
    needsFit = false
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  })
  canvas.addEventListener('pointermove', event => {
    if (!event.isPrimary) return
    const point = position(event)
    if (!drag) {
      hover = hit(point)
      canvas.style.cursor = hover ? 'pointer' : 'grab'
    } else {
      drag.moved ||= Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > 4
      if (drag.moved && drag.node) {
        Object.assign(drag.node, world(point), { vx: 0, vy: 0 })
      } else if (drag.moved) {
        view.x += point.x - drag.last.x
        view.y += point.y - drag.last.y
      }
      if (drag.moved) drag.last = point
    }
    requestDraw()
  })
  function endDrag(event) {
    if (!drag || !event.isPrimary) return
    const selected = event.type === 'pointerup' && !drag.moved && drag.node
    drag = null
    canvas.style.cursor = hover ? 'pointer' : 'grab'
    if (selected) onOpen(selected.id)
  }
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)
  canvas.addEventListener('pointerleave', () => {
    if (drag) return
    hover = null
    requestDraw()
  })
  return {
    show(data, selected, title, path) {
      activeId = selected
      const palette = ['#c1baf1', '#81d9d4', '#f4a8cc', '#90bafb', '#edd094']
      const groups = new Map([['', palette[0]]])
      nodes = data.notes.map((note, i) => {
        const angle = i * 2.39996323
        const radius = 52 * Math.sqrt(i)
        const group = note.folder.split('/')[0]
        if (!groups.has(group)) groups.set(group, palette[groups.size % palette.length])
        const neighbors = data.neighbors.get(note.id)
        return {
          id: note.id, label: title(note), path: path(note).toLocaleLowerCase(), neighbors, color: groups.get(group),
          x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, vx: 0, vy: 0,
          radius: 5 + Math.min(7, Math.sqrt(neighbors.size) * 2),
        }
      })
      const byId = new Map(nodes.map(node => [node.id, node]))
      links = data.edges.map(([a, b]) => [byId.get(a), byId.get(b)])
      hover = null
      drag = null
      running = true
      temperature = nodes.length > 1 ? 1 : 0
      for (let i = 0; i < (motion.matches ? 77 : 18) && temperature > .015; i++) tick()
      resize()
      fit()
      needsFit = true
      requestDraw()
    },
    hide() { running = false; cancelAnimationFrame(raf); raf = 0 },
    filter(value) { query = value; requestDraw() },
    fit() { needsFit = false; fit() },
    zoom(amount) { needsFit = false; zoom(amount) },
  }
}
