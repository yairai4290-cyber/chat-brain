export type Place = { at: [number, number] | null }
export type Item = Place & { id: string; label: string; area: string; path: string; n: number; kind?: string; about?: string }
export type Topic = Place & { id: string; label: string; n: number }
/** `used`: a topic touched an item, so many times. `code`: one file brings in the other. */
export type Edge = [from: string, to: string, kind: 'used' | 'code', times: number]
export type Graph = { areas: string[]; items: Item[]; topics: Topic[]; edges: Edge[] }
export type View = { graph: Graph | null; failed: boolean; picked: string | null; isOpen?: boolean; isShown?: boolean }

declare module 'claude-code' {
  interface PluginState {
    'chat-brain': { view: Shaped<View> }
  }
}
