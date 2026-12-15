import { expect, test } from 'claude-code/testing'

const GRAPH = {
  areas: ['server', 'web'],
  items: [
    { id: 'C:/p/server/main.py', label: 'main.py', area: 'server', path: 'C:/p/server/main.py', n: 5, at: [150, 120], kind: 'קוד פייתון', about: 'Starts <the> bot' },
    { id: 'C:/p/server/data.py', label: 'data.py', area: 'server', path: 'C:/p/server/data.py', n: 2, at: [180, 140] },
    { id: 'C:/p/web/<a>.ts', label: '<a>.ts', area: 'web', path: 'C:/p/web/<a>.ts', n: 1, at: null },
  ],
  topics: [{ id: 'topic:0', label: 'תוסיף מדידה', n: 3, at: [200, 100] }],
  edges: [['topic:0', 'C:/p/server/main.py', 'used', 2], ['topic:0', 'C:/p/web/<a>.ts', 'used', 1], ['C:/p/server/main.py', 'C:/p/server/data.py', 'code', 1]],
}
const BAND = {
  plugin: 'chat-brain',
  component: 'AbovePrompt',
  requestId: 'band',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 56, scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const stand = (on: any, run: object) => {
  on('command.register', () => ({ value: { command: 'brain' } }))
  on('theme.set', () => ({ value: { isDrawn: true } }))
  on('theme.clear', () => ({ value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: 'C:/t.jsonl' } }))
  on('process.run', () => ({ value: { stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...run } }))
}

test('a file shows its code tie, its request, and what was worked on with it', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  await $.command.run({ command: 'brain', args: 'main' } as never)
  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const words of [/^main\.py$/, /מחובר בקוד/, /הבקשות שנגעו בזה/, /עבדנו על זה יחד עם/]) {
      expect((await ui.find({ type: 'Text', text: words }))?.text).toMatch(words)
    }
    await ui.unmount()
  }
})

test('pressing a request shows what it touched, and back returns', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  await $.command.run({ command: 'brain', args: '' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'הבקשות האחרונות:topic:0' })
  expect((await ui.find({ type: 'Text', text: /במה זה נגע/ }))?.text).toMatch(/במה/)
  await ui.press({ key: 'back' })
  expect((await ui.find({ type: 'Text', text: /הקבצים המרכזיים/ }))?.text).toMatch(/הקבצים/)
  await ui.unmount()
})

test('on a phone the map stands upright, and a tapped row opens', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  await $.command.run({ command: 'brain', args: '' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'mobile' })
  const map = async () => JSON.stringify((await ui.find({ type: 'Svg' }))?.props)
  expect(await map()).toMatch(/viewBox=\\"0 0 296 400/)
  expect(await map()).toMatch(/cx=\\"120\\" cy=\\"150/)
  await ui.press({ key: 'הבקשות האחרונות:topic:0' })
  expect((await ui.find({ type: 'Text', text: /במה זה נגע/ }))?.text).toMatch(/במה/)
  await ui.unmount()
})

test('behind the chat the map is drawn with no names', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  await $.command.run({ command: 'brain', args: '' } as never)
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'chat-brain', component: 'Backdrop', requestId: 'b', surface, props: { scene: 'chat-galaxy', plugin: 'chat-brain', glass: false } } as never)
    const drawn = JSON.stringify((await ui.find({ type: 'Svg' }))?.props)
    expect(drawn).toMatch(/slice/)
    // Nothing moves: the app redraws a moving picture whole, and the galaxy hung it.
    expect(drawn).not.toMatch(/<animate|class="sky"/)
    expect(drawn).toMatch(/animation:none!important/)
    expect(drawn.includes('<text')).toBe(false)
    await ui.unmount()
  }
})

test('the button opens the map in the chat and closes it', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  await $.command.run({ command: 'brain', args: '' } as never)
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /הקבצים המרכזיים/ }))?.text).toMatch(/הקבצים/)
    await ui.press({ key: 'map' })
    expect(await ui.find({ type: 'Svg' })).toBe(undefined)
    await ui.press({ key: 'map' })
    expect((await ui.find({ type: 'Svg' }))?.type).toBe('Svg')
    await ui.unmount()
  }
})

test('every dot has a card saying what it is, and names fit a narrow box', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify({ ...GRAPH, topics: [{ ...GRAPH.topics[0], label: 'מילה '.repeat(20) }] }) })
  await $.command.run({ command: 'brain', args: '' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, bodyColumns: 80 } })
  const drawn = String((await ui.find({ type: 'Svg' }))?.props.source)
  for (const words of ['Starts &#60;the&#62; bot', 'קוד פייתון', 'נגענו בזה 5 פעמים', 'בקשה שלך']) expect(drawn.includes(words)).toBe(true)
  expect(drawn.match(/class="t"/g)?.length).toBe(3)
  expect(drawn.match(/:hover~#t/g)?.length).toBe(3)
  const name = (await ui.find({ key: 'הבקשות האחרונות:topic:0' }))?.text ?? ''
  expect(name.length > 5 && name.length < 42).toBe(true)
  await ui.unmount()
})

test('the galaxy comes up by itself, off takes it away, and /brain brings it back', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  on('tool.register', () => ({ value: { tool: 'mcp__chat-brain__recall' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: 'C:/p', surface: 'desktop', isInteractive: true })
  const button = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }).catch(() => null)
    const found = await ui?.find({ key: 'map' })
    await ui?.unmount()

    return found !== undefined
  }
  expect(await button()).toBe(true)
  await $.command.run({ command: 'brain', args: 'off' } as never)
  expect(await button()).toBe(false)
  await $.command.run({ command: 'brain', args: '' } as never)
  expect(await button()).toBe(true)
})

test('a failed reading says so', async ($, on) => {
  stand(on, { exitCode: 1 })
  await $.command.run({ command: 'brain', args: '' } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /לא הצלחתי/ }))?.text).toMatch(/לא הצלחתי/)
  await ui.unmount()
})

test('the lookup tool answers with paths', async ($, on) => {
  stand(on, { exitCode: 0, stdout: JSON.stringify(GRAPH) })
  const ran = await $.tool.call({ tool: 'mcp__chat-brain__recall', query: 'data.py' } as never)
  expect(JSON.stringify(ran)).toMatch(/main\.py/)
})
