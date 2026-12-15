import type { Graph, Item, Place, Topic } from '../types'

const COLORS = ['#e8825f', '#5fb3e8', '#7bc47f', '#d9b44a', '#b08ae0', '#e07fa8', '#6fcfc0', '#a9b0ba']
export const hebrew = /[\u0590-\u05ff]/
export const TOPIC = '#f4efe6'

export const colorOf = (graph: Graph, node: Item | Topic) =>
  'area' in node ? COLORS[Math.min(graph.areas.indexOf(node.area), COLORS.length - 1)]! : TOPIC

export const nodeOf = (graph: Graph, id: string | null) => [...graph.items, ...graph.topics].find(n => n.id === id)

export type Ties = { topics: Topic[]; items: Item[]; code: Item[] }

/** What a node is tied to: for a file, also the files the same topics touched, closest first. */
export const tiesOf = (graph: Graph, id: string): Ties => {
  const isTopic = id.startsWith('topic:')
  const used = graph.edges.filter(e => e[2] === 'used')
  const near = used.filter(e => e[isTopic ? 0 : 1] === id)
  const topics = new Set(near.map(e => e[0]))
  const weight = new Map<string, number>()
  for (const [topic, item, , times] of isTopic ? near : used.filter(e => topics.has(e[0]) && e[1] !== id)) {
    weight.set(item, (weight.get(item) ?? 0) + (isTopic ? times : 1))
  }
  const code = new Set(graph.edges.flatMap(([a, b, kind]) => (kind !== 'code' ? [] : a === id ? [b] : b === id ? [a] : [])))

  return {
    topics: isTopic ? [] : graph.topics.filter(t => topics.has(t.id)),
    items: graph.items.filter(i => weight.has(i.id) && !code.has(i.id)).sort((a, b) => weight.get(b.id)! - weight.get(a.id)!),
    code: graph.items.filter(i => code.has(i.id)),
  }
}

export const search = (graph: Graph, words: string) => {
  const want = words.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (n: Item | Topic) => {
    const text = `${n.label} ${'area' in n ? `${n.area} ${n.path}` : ''}`.toLowerCase()

    return want.filter(w => text.includes(w)).length
  }

  return [...graph.items, ...graph.topics]
    .map(n => [score(n), n] as const)
    .filter(([s]) => s > 0)
    .sort((a, b) => b[0] - a[0] || b[1].n - a[1].n)
    .map(([, n]) => n)
}

const safe = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const short = (s: string, most = 32) => (s.length > most ? `${s.slice(0, most - 1)}…` : s)

// A dot and the ends of its lines rise and sink together, so nothing comes loose.
const LIFT = 3.5
const pace = (id: string) => {
  const seed = [...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7)

  return `dur="${9 + (seed % 6)}s" begin="-${seed % 14}s" repeatCount="indefinite"`
}
const float = (end: 'y1' | 'y2', y: number, id: string) =>
  `<animate attributeName="${end}" values="${y};${y + LIFT};${y};${y - LIFT};${y}" ${pace(id)}/>`

// Two arms of small stars around a bright middle, the same on every drawing.
const STARS = Array.from({ length: 190 }, (_, i) => {
  const far = i < 130
  const turn = i * 2.399
  const out = far ? 14 + (i / 130) * 190 : 40 + ((i * 53) % 190)
  const angle = far ? (i % 2) * Math.PI + out / 48 + Math.sin(i * 12.9) * 0.42 : turn
  const x = 200 + Math.cos(angle) * out * 1.12
  const y = 148 + Math.sin(angle) * out * 0.68

  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.4 + ((i * 7) % 5) * 0.16).toFixed(2)}" fill="${i % 9 === 0 ? '#f3c9a5' : i % 5 === 0 ? '#a9c8f5' : '#dfe5f2'}" opacity="${(0.25 + ((i * 11) % 6) * 0.1).toFixed(2)}"/>`
}).join('')

const SMALL_STARS = STARS.replace(/ r="([\d.]+)"/g, (_, r) => ` r="${(Number(r) * 0.38).toFixed(2)}"`)

// A faint cloud in each area's colour, where its dots sit.
const clouds = (graph: Graph) =>
  graph.areas
    .map((area, i) => {
      const own = graph.items.filter(n => n.area === area && n.at)
      if (!own.length) return ''
      const mid = (axis: 0 | 1) => (own.reduce((sum, n) => sum + n.at![axis], 0) / own.length).toFixed(1)
      const r = 34 + Math.min(46, own.length * 4)

      return `<radialGradient id="c${i}"><stop offset="0" stop-color="${colorOf(graph, own[0]!)}" stop-opacity=".26"/><stop offset="1" stop-color="${colorOf(graph, own[0]!)}" stop-opacity="0"/></radialGradient><ellipse cx="${mid(0)}" cy="${mid(1)}" rx="${r * 1.25}" ry="${r}" fill="url(#c${i})"/>`
    })
    .join('')

/** What a dot is, in a few short lines. */
export const tellOf = (graph: Graph, node: Item | Topic): string[] => {
  const times = (n: number) => (n === 1 ? 'פעם אחת' : `${n} פעמים`)
  if (!('area' in node)) {
    const files = tiesOf(graph, node.id).items.length

    return ['בקשה שלך', files === 1 ? 'נגעה בקובץ או כלי אחד' : `נגעה ב-${files} קבצים וכלים`]
  }
  const last = tiesOf(graph, node.id).topics[0]

  return [[node.kind, node.area, `נגענו בזה ${times(node.n)}`].filter(Boolean).join(' · '), node.about ?? '', last ? `לאחרונה: ${last.label}` : ''].filter(Boolean)
}

const wrap = (text: string, wide: number, most: number) => {
  const lines = ['']
  for (const word of text.split(' ')) {
    const at = lines.length - 1
    if (lines[at] && `${lines[at]} ${word}`.length > wide) lines.push(word)
    else lines[at] = `${lines[at]} ${word}`.trim()
  }
  if (lines.length > most) lines[most - 1] += '…'

  return lines.slice(0, most).map(l => short(l, wide + 2))
}

/**
 * `isTall` stands the same map on its side, with larger names, for a phone held upright.
 * `isBehind` draws it to lie behind the chat: no names, small soft dots, sky past every edge.
 */
export const brain = (wide: Graph, picked: string | null, isTall = false, isBehind = false) => {
  const turned = <T extends Place>(n: T): T => ({ ...n, at: n.at && [n.at[1], n.at[0]] })
  const graph = isTall ? { ...wide, items: wide.items.map(turned), topics: wide.topics.map(turned) } : wide
  const [width, height, font, names] = isTall ? [296, 400, 10.5, 18] : [400, 290, 11, 10]
  const thin = isBehind ? 0.5 : 1
  const nodes = [...graph.items, ...graph.topics].filter(n => n.at)
  const at = new Map(nodes.map(n => [n.id, n.at!]))
  const isOn = picked !== null && at.has(picked)
  const near = new Set(isOn ? [picked, ...graph.edges.flatMap(([a, b]) => (a === picked ? [b] : b === picked ? [a] : []))] : [])
  const lines = graph.edges
    .filter(([a, b]) => at.has(a) && at.has(b))
    .map(([a, b, kind]) => {
      const [x1, y1] = at.get(a)!
      const [x2, y2] = at.get(b)!
      const lit = isOn && (a === picked || b === picked)
      const color = colorOf(graph, nodeOf(graph, b)!)

      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${(lit ? 1.6 : 0.7) * thin}" opacity="${lit ? 0.95 : isOn ? 0.08 : 0.38}"${kind === 'code' ? ' stroke-dasharray="3 2"' : ''}>${isBehind ? '' : float('y1', y1, a) + float('y2', y2, b)}</line>`
    })

  // The card under the pointer. All cards come after all dots, so none is covered.
  const tips: string[] = []
  const tip = (n: Item | Topic, i: number) => {
    const [x, y] = n.at!
    const said = [...wrap(n.label, 36, 'area' in n ? 1 : 3), ...tellOf(graph, n).flatMap(line => wrap(line, 40, 2))]
    const half = Math.min(width / 2 - 4, Math.max(...said.map(l => l.length)) * font * 0.27 + 8)
    const tall = said.length * font * 1.35 + 8
    const tx = Math.min(width - 4 - half, Math.max(4 + half, x))
    const ty = y > height / 2 ? Math.max(4, y - 14 - tall) : Math.min(height - 4 - tall, y + 14)
    const text = said.map((l, k) => `<text x="${tx.toFixed(1)}" y="${(ty + 4 + (k + 0.85) * font * 1.35).toFixed(1)}"${k ? ' opacity=".82"' : ' font-weight="700"'}${hebrew.test(l) ? ' direction="rtl"' : ''}>${safe(l)}</text>`)

    return `<g class="t" id="t${i}"><rect x="${(tx - half).toFixed(1)}" y="${ty.toFixed(1)}" width="${(half * 2).toFixed(1)}" height="${tall.toFixed(1)}" rx="5" fill="#1a2036" stroke="${colorOf(graph, n)}" stroke-width=".8"/>${text.join('')}</g>`
  }

  // Names that fit stay on; the card tells every one.
  const taken: [number, number, number][] = []
  const drawn = [...nodes]
    .sort((a, b) => Number(b.id === picked) - Number(a.id === picked) || Number(near.has(b.id)) - Number(near.has(a.id)) || b.n - a.n)
    .map((n, i) => {
      if (!isBehind) tips.push(tip(n, i))
      const [x, y] = n.at!
      const isTopic = !('area' in n)
      const r = +(Math.min(8, 2.6 + Math.sqrt(n.n)) * thin).toFixed(2)
      const label = short(n.label, isTall ? 24 : 32)
      const half = label.length * font * 0.306
      const tx = Math.min(width - 4 - half, Math.max(4 + half, x))
      const ty = y - r - 3
      const fits = !taken.some(([ox, oy, oh]) => Math.abs(oy - ty) < font * 1.18 && Math.abs(ox - tx) < oh + half + 3)
      const named = fits && (isOn ? near.has(n.id) : !isTopic && taken.length < names)
      if (named) taken.push([tx, ty, half])
      const color = colorOf(graph, n)
      const shape = isTopic
        ? `<rect x="${x - r * 0.75}" y="${y - r * 0.75}" width="${r * 1.5}" height="${r * 1.5}" transform="rotate(45 ${x} ${y})" fill="${color}"/>`
        : `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`

      return `<g class="n"${isBehind ? '' : ` id="n${i}"`} opacity="${isOn && !near.has(n.id) ? 0.2 : 1}">${isBehind ? '' : `<animateTransform attributeName="transform" type="translate" values="0 0;0 ${LIFT};0 0;0 -${LIFT};0 0" ${pace(n.id)}/><circle cx="${x}" cy="${y}" r="${r + 4}" fill="transparent"/>`}${shape}${n.id === picked ? `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="none" stroke="${TOPIC}" stroke-width="1.2"/>` : ''}${isBehind || !named ? '' : `<text x="${tx}" y="${ty}"${hebrew.test(label) ? ' direction="rtl"' : ''}>${safe(label)}</text>`}</g>`
    })
    .reverse()

  const [left, top, across, down] = !isBehind ? [0, 0, width, height] : isTall ? [-20, -120, 336, 640] : [-60, -20, 520, 336]

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${across} ${down}" preserveAspectRatio="xMidYMid ${isBehind ? 'slice' : 'meet'}"><style>
text{font:${font}px system-ui,sans-serif;fill:#f4efe6;text-anchor:middle;paint-order:stroke;stroke:#0a0d18;stroke-width:3px;stroke-linejoin:round;pointer-events:none}
.n:hover{opacity:1}.t{visibility:hidden;pointer-events:none}.t text{stroke:none}${tips.map((_, i) => `#n${i}:hover~#t${i}`).join()}{visibility:visible}
.sky{transform-origin:200px 148px;animation:turn 240s linear infinite}
@keyframes turn{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.sky{animation:none}}
</style><radialGradient id="core"><stop offset="0" stop-color="#ffe3c2" stop-opacity=".3"/><stop offset=".35" stop-color="#8f9be0" stop-opacity=".13"/><stop offset="1" stop-color="#8f9be0" stop-opacity="0"/></radialGradient>
<rect x="${left}" y="${top}" width="${across}" height="${down}" rx="${isBehind ? 0 : 10}" fill="#0a0d18"/><g${isTall ? ' transform="matrix(0 1 1 0 0 0)"' : ''}><ellipse cx="200" cy="148" rx="190" ry="120" fill="url(#core)"/><g${isBehind ? ' transform="translate(-130 -96.2) scale(1.65)"' : ''}><g${isBehind ? '' : ' class="sky"'}>${isBehind ? SMALL_STARS : STARS}</g></g></g>${clouds(graph)}
<g opacity="${isBehind ? 0.7 : 1}">${lines.join('')}${drawn.join('')}${tips.join('')}</g></svg>`
}
