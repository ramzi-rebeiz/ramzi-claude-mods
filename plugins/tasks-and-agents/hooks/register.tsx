import type { Elements, EngineInterface, Register } from 'claude-code'
import { BUTTON_PX, COL_PX, EYE_PX, eyeSvg, HOVER_FILL, textPx } from './drawn'
import { appendLog, claudeDirOf, clientOf, endPane, findPaths, inVsCode, loadCloud, markPane, mkdirs, paneRows, paneTurn, readSwitches, servePane, startPane, tildePath, writeSwitches } from './platform'

import type { BandPlan, Helper, HelperPhase, HelperProgress, PlanStatus, Step, StepKind } from '../types'
import { type Usage, usageTotal, costOf, contextOf, ctxPercent, isFable, fmtTokens, fmtCost } from './usage'
import { connectorName, splitTool } from './connectors'

const NAME = 'tasks-and-agents'
// Ramzi's patch: the id is tasks-and-agents, its command and pane /tasks-agents (tasks-and-agents and /helpers
// until 2026-11-29); shown as Tasks and Agents, its pane tab Tasks.
const PANE = 'tasks-agents'
// The name a person reads.
const TITLE = 'Tasks'
const SHOWN = 'Tasks and Agents'
const HELPERS = { plugin: 'tasks-and-agents', key: 'helpers' } as const
const CLOCK = { plugin: 'tasks-and-agents', key: 'clock' } as const
const VIEW = { plugin: 'tasks-and-agents', key: 'view' } as const
const COST = { plugin: 'tasks-and-agents', key: 'cost' } as const
const OFF = { plugin: 'tasks-and-agents', key: 'off' } as const
const PLAN = { plugin: 'tasks-and-agents', key: 'plan' } as const
const SHIM = { plugin: 'tasks-and-agents', key: 'shimmer' } as const
// Ramzi's patch: false while the person hid the bar above the chat from the pane.
const BAND = { plugin: 'tasks-and-agents', key: 'band' } as const

const TICK_MS = 300
// Ramzi's patch: every state write redraws the whole desktop app (the band, the pane, other mods'
// buttons), so a 300 ms tick there made it all jitter three times a second. The tick now writes
// only while a terminal drew the pane within TERMINAL_HOLD_MS (each tick's redraw keeps that
// fresh), the desktop animates in CSS, and elapsed times move on each event and every SLOW_MS.
const TERMINAL_HOLD_MS = 1000
const SLOW_MS = 10_000
const POLL_MS = 2000
const SWITCH_MS = 3000
const MAX_STEPS = 200
// The pet's default picture size in CSS pixels (petSvg and petAnimSvg take the card's own).
const PET_PX_W = 64
const PET_PX_H = 34
// Ramzi's patch: a compact card (the default) is four lines tall, so its pet is smaller.
const PET_W_C = 8
const PET_PX_W_C = 52
const PET_PX_H_C = 27
// Ramzi's patch: the pet's picture is wider than the crab, so a working one can walk across it,
// and wider still for what it holds (a palette in its left claw, a fishing rod in its right),
// and taller for its hat: the grid runs from x -4 to 32 and from y -5 (hat tops) to 14 (feet).
const WALK = 4
const PET_VIEW = '-4 -5 36 19'
// One walk across the lane and back, in seconds: one loop that ends where it starts.
const WALK_S = 4.8
// A running pet changes frame every second tick: about every 600 ms.
const FRAME_TICKS = 2

const ACCENT = '#d97757'
const GOOD = '#16a34a'
const BAD = '#dc2626'
// Ramzi's patch: a Fable model's name, and its share of the tokens, in their own colour.
const FABLE = '#a78bfa'
// Ramzi's patch: an eye button drawn as one picture, drawn.ts's eyeSvg as the Mods pane's eyes are: a
// rounded border, no fill (`over` fills it grey), the eye, and "chat" after it when `label` says so.
// One row tall: a Box border would take a row above and below on the desktop.
const eyeChipW = (label: boolean) => (label ? 56 : EYE_PX)
const chatLabel = () => `<style>.t{fill:#6b6b6b}@media (prefers-color-scheme: dark){.t{fill:#a3a3a3}}</style><text class="t" x="24" y="14" font-family="${FONT}" font-size="12">chat</text>`
const eyeChipSvg = (open: boolean, label: boolean, over = false) => eyeSvg(open, over, eyeChipW(label), label ? chatLabel() : '')
// Ramzi's patch: an eye chip on the desktop, in its keyed Box under a click layer (hit.tsx). Its plain
// look and its grey one (`over`, filled inside its own outline) are both drawn, the grey one moved out
// of the site, and the keyed Box's own hover swaps them in place, so the grey comes the moment the
// pointer does: no hook runs and nothing redraws (a redraw on hit.tsx's report came a beat late). A
// blank picture holds the room and both looks lie in layers laid out as it is, placed at 0/0/0/0 with
// the picture centred, so they never drift apart (a copy laid over the in-flow eye drew as an oval
// above the band's eye). A hover may move a placed Box but never hide one, hence AWAY.
const EYE_LAYER = { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' } as const
const EYE_HERE = { top: 0, bottom: 0 }
const EYE_AWAY = { top: -999, bottom: 999 }
// The two looks of a drawn control, swapped by the nearest keyed Box's hover (this mod's one way to
// draw a hover look): a blank picture holds the room, the plain and the lit pictures lie in layers.
function twoPics(els: Pick<Elements['desktop'], 'Box' | 'Svg'>, state: string, plain: string, lit: string, w: number, tall: number, alt: string) {
  const { Box, Svg } = els
  return [
    <Box key={`${state}-plain`} {...EYE_LAYER} {...EYE_HERE} hover={EYE_AWAY}>
      <Svg key={`${state}-pic`} source={plain} alt={alt} width={w} height={tall} />
    </Box>,
    <Box key={`${state}-over`} {...EYE_LAYER} {...EYE_AWAY} hover={EYE_HERE}>
      <Svg key={`${state}-lit`} source={lit} alt={alt} width={w} height={tall} />
    </Box>,
    <Svg key={`${state}-room`} source={`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${tall}" viewBox="0 0 ${w} ${tall}"/>`} alt={alt} width={w} height={tall} />,
  ]
}
function eyeChip(els: Pick<Elements['desktop'], 'Box' | 'Svg' | 'Client'>, key: string, open: boolean, label: boolean, alt: string) {
  const { Box, Client } = els
  const w = eyeChipW(label)
  const state = `${key}-${open ? 'open' : 'shut'}`
  return (
    <Box key={`${key}-box`} position="relative" flexDirection="row" alignItems="center" flexShrink={0}>
      {twoPics(els, state, eyeChipSvg(open, label), eyeChipSvg(open, label, true), w, BUTTON_PX, alt)}
      <Box position="absolute" top={0} left={0} right={0} bottom={0}>
        <Client key={key} module="./hit.tsx" props={{ id: key }} width="100%" height="100%" />
      </Box>
    </Box>
  )
}
// Ramzi's patch: the bar's eye above the chat (band-hide) and the pane's eye-and-chat (band-toggle), drawn
// by one helper on every surface; every press of either goes to bandPress. `shown`: the bar shows above
// the chat. A picture under a click layer on the desktop; where a picture draws but no Client does (a
// cloud session), a Button saying what its press does, since a ◉ there read as a state (first cloud
// test, 2026-11-30); the terminal keeps its glyphs. `px`: its width beside the bar's picture.
type BandEye = 'band-hide' | 'band-toggle'
function bandWord(element: BandEye, shown: boolean): string {
  return element === 'band-hide' ? 'Hide bar' : shown ? 'Hide from chat' : 'Show in chat'
}
type EyeEls = Pick<Elements['desktop'], 'Box' | 'Button'> & { Svg: Elements['desktop']['Svg'] | null; Client: Elements['desktop']['Client'] | undefined }
function bandEye(els: EyeEls, element: BandEye, shown: boolean): { el: unknown; px: number } {
  const { Box, Button, Svg, Client } = els
  const label = element === 'band-toggle'
  if (Svg && Client) return { el: eyeChip({ Box, Svg, Client }, element, shown, label, label ? (shown ? 'bar shown in chat' : 'bar hidden from chat') : 'hide this bar from the chat'), px: eyeChipW(label) }
  const noop = () => undefined
  if (Svg) {
    const word = bandWord(element, shown)
    return { el: <Button key={element} label={word} dimColor onPress={noop} />, px: Math.ceil(([...word].length + 4) * COL_PX) }
  }
  const el = label ? <Button key={element} label={`${shown ? '◉' : '◌'} chat`} dimColor onPress={noop} /> : <Button key={element} label="◉" plain dimColor onPress={noop} />
  return { el, px: eyeChipW(label) }
}
// Ramzi's patch: a card's arrow, a real chevron (the text glyph drew as a one-pixel sliver), bold in
// the card's colour; grey under the pointer anywhere on the bar, which opens the steps as it does.
const ARROW_PX = 14
const CHEVRON_RIGHT = 'm9 18 6-6-6-6'
const CHEVRON_DOWN = 'm6 9 6 6 6-6'
const arrowSvg = (open: boolean, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ARROW_PX}" height="${ARROW_PX}" viewBox="0 0 24 24"><path d="${open ? CHEVRON_DOWN : CHEVRON_RIGHT}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
// The thin line that parts the Finished cards from the ones above them.
const dividerSvg = (w: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="1" viewBox="0 0 ${w} 1"><rect width="${w}" height="1" fill="#80808059"/></svg>`
// The task bar is a purple gradient, light at the start and deep at the head (after Johnny's Savvy Progress).
const P_LIGHT = '#c4b5fd'
const P_MID = '#8b5cf6'
const P_DEEP = '#6d28d9'
// Quarter circles read clearly on desktop fonts and in the terminal.
const SPIN = ['◐', '◓', '◑', '◒']


// ---------- Pets: a pixel Claude crab in a costume, one costume per helper ----------

type Px = [x: number, y: number]


// Eyes and outline are the same on every pet.
const EYE = '#2b1d16'
const OUTLINE = '#2b1d16'
const FRAMES = 4

const span = (y: number, from: number, to: number): Px[] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, y] as Px)

/**
 * One frame of the crab on a 16 by 12 grid. Frame 0 stands; 1 hops up a pixel with
 * its legs moved; 2 stands and blinks; 3 raises both claws.
 */
function crab(frame: number): { body: Px[]; eyes: Px[]; dy: number } {
  const dy = frame === 1 ? 0 : 1
  const clawsUp = frame === 3
  const body: Px[] = [
    ...span(1, 3, 12),
    ...span(2, 3, 12),
    ...span(3, 3, 12),
    ...(clawsUp ? span(4, 3, 12) : span(4, 1, 14)),
    ...(clawsUp ? span(5, 3, 12) : span(5, 1, 14)),
    ...span(6, 3, 12),
    ...span(7, 3, 12),
  ]
  if (clawsUp) body.push([1, 2], [2, 2], [1, 3], [2, 3], [13, 2], [14, 2], [13, 3], [14, 3])
  const legs = frame % 2 === 1 ? [3, 5, 10, 12] : [4, 6, 9, 11]
  for (const x of legs) body.push([x, 8], [x, 9])
  const eyes: Px[] = frame === 2 ? [[5, 4], [10, 4]] : [[5, 3], [5, 4], [10, 3], [10, 4]]
  const move = (p: Px): Px => [p[0], p[1] + dy]
  return { body: body.map(move), eyes: eyes.map(move), dy }
}

// Ramzi's patch: every crab is Claude's orange, in one of twelve costumes: a hat (or helmet,
// headphones, crown) and something goofy in its claw. A helper is told apart by its costume, and
// its card's bar and border take the costume's colour. Pixels are on the crab's grid: its body is
// x 3 to 12 and y 1 to 7, its claws x 1 to 2 and 13 to 14 at y 4 and 5, so a hat sits at y 0 and
// above and a prop starts at x 15. `loose` pixels (steam, notes, a string) get no outline.
type CostumePx = [x: number, y: number, color: string]
const row = (y: number, from: number, to: number, c: string): CostumePx[] => span(y, from, to).map(([x]) => [x, y, c] as CostumePx)
const CLAY = '#d97757'
type Costume = { name: string; prop: string; color: string; hat: CostumePx[]; item: CostumePx[]; loose?: CostumePx[] }
const W_ = '#f8fafc'
const PAN = '#4b5563'
const WOOD = '#7c4a1e'
const GOLD = '#fde047'
const STEAM = '#cbd5e1'
const K_ = '#1f2937'
const COSTUMES: Costume[] = [
  {
    name: 'chef',
    prop: 'a frying pan with an egg',
    color: '#f59e0b',
    hat: [...row(-4, 5, 6, W_), ...row(-4, 9, 10, W_), ...row(-3, 4, 11, W_), ...row(-2, 4, 11, W_), ...row(-1, 5, 10, '#e2e8f0'), ...row(0, 5, 10, W_)],
    item: [...row(2, 16, 19, PAN), [15, 3, PAN], [16, 3, '#ffffff'], [17, 3, '#fbbf24'], [18, 3, '#ffffff'], [19, 3, '#ffffff'], [20, 3, PAN], ...row(4, 15, 19, PAN)],
  },
  {
    name: 'wizard',
    prop: 'a magic wand',
    color: '#8b5cf6',
    hat: [...row(-4, 8, 8, '#7c3aed'), ...row(-3, 7, 8, '#7c3aed'), [6, -2, '#7c3aed'], [7, -2, GOLD], ...row(-2, 8, 9, '#7c3aed'), ...row(-1, 5, 10, '#7c3aed'), ...row(0, 3, 12, '#6d28d9')],
    item: [[15, 4, WOOD], [16, 3, WOOD], [17, 2, WOOD], [18, 0, GOLD], [17, 1, GOLD], [18, 1, '#ffffff'], [19, 1, GOLD], [18, 2, GOLD]],
    loose: [[20, -1, GOLD], [16, -1, '#c4b5fd'], [21, 2, '#c4b5fd']],
  },
  {
    name: 'builder',
    prop: 'a mug of coffee',
    color: '#eab308',
    hat: [...row(-2, 6, 9, '#facc15'), ...row(-1, 5, 10, '#facc15'), ...row(0, 3, 12, '#ca8a04')],
    item: [[15, 2, W_], [16, 2, '#92400e'], [17, 2, W_], ...row(3, 15, 17, W_), [18, 3, W_], ...row(4, 15, 17, W_)],
    loose: [[16, 0, STEAM], [17, -1, STEAM], [16, -2, STEAM]],
  },
  {
    name: 'pirate',
    prop: 'a parrot',
    color: '#22c55e',
    // A tricorn with a skull, and a patch over the left eye.
    hat: [[4, -2, K_], [5, -2, K_], [10, -2, K_], [11, -2, K_], ...row(-1, 4, 6, K_), ...row(-1, 7, 8, W_), ...row(-1, 9, 11, K_), ...row(0, 3, 12, K_), ...row(2, 3, 7, K_), [4, 3, K_], [6, 3, K_], [4, 4, K_], [6, 4, K_]],
    item: [[16, 0, '#ef4444'], [17, 0, '#ef4444'], [16, 1, '#22c55e'], [17, 1, '#111827'], [18, 1, '#facc15'], ...row(2, 15, 17, '#22c55e'), [16, 3, '#16a34a'], [15, 3, '#3b82f6'], [15, 4, '#3b82f6']],
  },
  {
    name: 'party animal',
    prop: 'a balloon',
    color: '#ec4899',
    hat: [...row(-4, 7, 8, '#ffffff'), ...row(-3, 7, 8, '#ec4899'), ...row(-2, 6, 9, GOLD), ...row(-1, 6, 9, '#ec4899'), ...row(0, 5, 10, GOLD)],
    item: [[17, -4, '#3b82f6'], [16, -3, '#93c5fd'], [17, -3, '#3b82f6'], [18, -3, '#3b82f6'], ...row(-2, 16, 18, '#3b82f6'), [17, -1, '#3b82f6']],
    loose: [[17, 0, '#9ca3af'], [16, 1, '#9ca3af'], [16, 2, '#9ca3af'], [15, 3, '#9ca3af']],
  },
  {
    name: 'royal',
    prop: 'a sceptre',
    color: '#d946ef',
    hat: [[4, -2, GOLD], ...row(-2, 7, 8, GOLD), [11, -2, GOLD], ...row(-1, 4, 11, GOLD), ...row(0, 4, 11, '#eab308'), [6, 0, '#dc2626'], [9, 0, '#2563eb']],
    item: [[15, 4, '#ca8a04'], [16, 3, '#ca8a04'], [17, 2, '#ca8a04'], ...row(1, 18, 19, '#d946ef'), ...row(0, 18, 19, '#d946ef'), [18, -1, GOLD]],
  },
  {
    name: 'propeller kid',
    prop: 'an ice cream cone',
    color: '#3b82f6',
    hat: [...row(-3, 4, 6, '#ef4444'), ...row(-3, 7, 8, '#374151'), ...row(-3, 9, 11, '#facc15'), ...row(-2, 7, 8, '#374151'), ...row(-1, 5, 10, '#2563eb'), ...row(0, 4, 11, '#2563eb')],
    item: [[17, 0, '#dc2626'], ...row(1, 15, 17, '#f9a8d4'), ...row(2, 15, 17, '#f9a8d4'), [15, 3, '#d4a373'], [16, 3, '#b07d4f'], [17, 3, '#d4a373'], [16, 4, '#d4a373']],
  },
  {
    name: 'gentleman',
    prop: 'a cup of tea',
    color: '#64748b',
    // A top hat and a curly moustache under the eyes.
    hat: [...row(-4, 5, 10, '#4b5563'), ...row(-3, 5, 10, '#4b5563'), ...row(-2, 5, 10, '#4b5563'), ...row(-1, 5, 10, '#dc2626'), ...row(0, 3, 12, '#6b7280'), ...row(6, 6, 9, '#3f2a1d'), [5, 5, '#3f2a1d'], [10, 5, '#3f2a1d']],
    item: [[16, 3, W_], [17, 3, '#a16207'], [18, 3, W_], [19, 3, W_], ...row(4, 16, 18, W_), ...row(5, 15, 19, '#e5e7eb')],
    loose: [[17, 1, STEAM], [18, 0, STEAM]],
  },
  {
    name: 'DJ',
    prop: 'a microphone',
    color: '#84cc16',
    hat: [...row(-1, 4, 11, '#9ca3af'), [3, 0, '#9ca3af'], [12, 0, '#9ca3af'], ...row(1, 1, 2, '#ef4444'), ...row(2, 1, 2, '#ef4444'), ...row(1, 13, 14, '#ef4444'), ...row(2, 13, 14, '#ef4444')],
    item: [[15, 4, '#374151'], [16, 3, '#374151'], ...row(2, 17, 18, '#d1d5db'), ...row(1, 17, 18, '#d1d5db')],
    loose: [[19, -1, '#a78bfa'], [20, -1, '#a78bfa'], [20, -2, '#a78bfa'], [20, -3, '#a78bfa'], [21, -3, '#a78bfa']],
  },
  {
    name: 'viking',
    prop: 'a rubber duck',
    color: '#f97316',
    hat: [...row(-2, 7, 8, '#9ca3af'), ...row(-1, 5, 10, '#9ca3af'), ...row(0, 4, 11, '#6b7280'), [3, -1, '#fef3c7'], [2, -2, '#fef3c7'], [2, -3, '#fef3c7'], [12, -1, '#fef3c7'], [13, -2, '#fef3c7'], [13, -3, '#fef3c7']],
    item: [[16, 1, '#facc15'], [17, 1, '#111827'], [18, 1, '#f97316'], ...row(2, 15, 18, '#facc15'), ...row(3, 15, 18, '#facc15')],
    loose: [[19, -1, '#bae6fd'], [20, -2, '#bae6fd']],
  },
  {
    name: 'painter',
    prop: 'a brush and palette',
    color: '#e11d48',
    hat: [[6, -2, '#e11d48'], ...row(-1, 4, 10, '#e11d48'), ...row(0, 4, 11, '#be123c')],
    item: [
      [15, 4, '#a16207'], [16, 3, '#a16207'], [17, 2, '#a16207'], [18, 1, '#e5e7eb'], [19, 0, '#3b82f6'],
      // The palette in the left claw, with dabs of paint.
      [-3, 3, '#ef4444'], ...row(3, -2, -1, '#d6b48a'), [0, 3, '#d6b48a'], [-3, 4, '#d6b48a'], [-2, 4, '#d6b48a'], [-1, 4, '#3b82f6'], [0, 4, '#d6b48a'],
      [-3, 5, '#d6b48a'], [-2, 5, '#22c55e'], ...row(5, -1, 0, '#d6b48a'), ...row(6, -2, -1, '#d6b48a'),
    ],
  },
  {
    name: 'angler',
    prop: 'a fishing rod with a catch',
    color: '#14b8a6',
    hat: [[6, -2, '#a3a36a'], ...row(-1, 5, 10, '#a3a36a'), [10, -1, '#ef4444'], ...row(0, 3, 12, '#84843f')],
    item: [[15, 4, WOOD], [16, 3, WOOD], [17, 2, WOOD], [18, 1, WOOD], [19, 0, WOOD], [20, -1, WOOD], [20, 3, '#111827'], [21, 3, '#38bdf8'], [22, 3, '#38bdf8'], ...row(4, 20, 22, '#38bdf8'), [23, 3, '#0ea5e9'], [23, 4, '#0ea5e9'], [24, 2, '#0ea5e9'], [24, 5, '#0ea5e9']],
    loose: [[21, 0, STEAM], [21, 1, STEAM], [21, 2, STEAM]],
  },
]
// The colour list the desk hands out, in costume order (a helper's `hue` picks its costume).
const HUES = COSTUMES.map(c => ({ name: c.name, color: c.color }))
const costumeOf = (hue: number) => COSTUMES[((hue % COSTUMES.length) + COSTUMES.length) % COSTUMES.length]!
const hueOf = (hue: number) => HUES[((hue % HUES.length) + HUES.length) % HUES.length]!

const petCache = new Map<string, string>()
const partsCache = new Map<string, string>()

/** One frame's rects: outline, body, costume, eyes, then loose bits. The costume moves with the body when it hops. */
function petParts(hue: number, frame: number) {
  const key = `${hue % HUES.length}:${frame}`
  const hit = partsCache.get(key)
  if (hit) return hit
  const { body, eyes, dy } = crab(frame)
  const c = costumeOf(hue)
  const move = (p: CostumePx[]) => p.map(([x, y, col]) => [x, y + dy, col] as CostumePx)
  const worn = move([...c.hat, ...c.item])
  const loose = move(c.loose ?? [])
  const has = new Set([...body, ...worn].map(([x, y]) => `${x},${y}`))
  // A one-pixel outline round the body and costume, so every colour reads on light and dark.
  const ring = new Set<string>()
  for (const [x, y] of [...body, ...worn]) {
    for (const [ax, ay] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Px[]) {
      const k = `${ax},${ay}`
      if (!has.has(k)) ring.add(k)
    }
  }
  const rect = (x: number, y: number, col: string) => `<rect x="${x + 1}" y="${y + 1}" width="1" height="1" fill="${col}"/>`
  const parts = [
    ...[...ring].map(k => {
      const [x, y] = k.split(',').map(Number)
      return rect(x!, y!, OUTLINE)
    }),
    ...body.map(([x, y]) => rect(x, y, CLAY)),
    ...worn.map(([x, y, col]) => rect(x, y, col)),
    ...eyes.map(([x, y]) => rect(x, y, EYE)),
    ...loose.map(([x, y, col]) => rect(x, y, col)),
  ]
  const out = parts.join('')
  partsCache.set(key, out)
  return out
}

/** A pet standing still, in the middle of its lane. */
function petSvg(hue: number, frame: number, w = PET_PX_W, h = PET_PX_H) {
  const key = `${hue % HUES.length}:${frame}:${w}x${h}`
  const hit = petCache.get(key)
  if (hit) return hit
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${PET_VIEW}" width="${w}" height="${h}" shape-rendering="crispEdges"><g transform="translate(${WALK / 2} 0)">${petParts(hue, frame)}</g></svg>`
  petCache.set(key, svg)
  return svg
}

// Ramzi's patch: the poses of one working loop, 300 ms each: the legs shuffle (stand, step) as it
// walks, then it blinks and waves its claws. The loop ends on a step and starts on a stand, the
// same pair as every other beat, so its end flows into its start with no jump.
const POSES = [0, 1, 0, 1, 0, 1, 2, 3]
const POSE_S = 0.3
const POSE_LOOP_S = POSE_S * POSES.length

/**
 * Ramzi's patch: a running pet on the desktop holds all four frames and steps through them in CSS,
 * phase-locked to the clock (see phaseAt), instead of a state write every 300 ms per frame. It
 * also walks across its lane and back, as Ben AI's terminal pets scurry, so a working helper
 * reads as busy at a glance; each seat starts at its own point of the walk. Both loops end
 * exactly where they start (the walk's 0% and 100% are the same place), so nothing teleports
 * when a loop comes round.
 */
function petAnimSvg(hue: number, seat: number, w = PET_PX_W, h = PET_PX_H) {
  const step = 100 / POSES.length
  // One keyframe list per frame: shown on its own beats, hidden on the others; step-end holds each beat.
  const poseKeys = (f: number) => POSES.map((p, i) => `${(i * step).toFixed(2)}%{opacity:${p === f ? 1 : 0}}`).join('') + `100%{opacity:${POSES[0] === f ? 1 : 0}}`
  const css = Array.from(
    { length: FRAMES },
    (_, f) => `.${S}f${f}{animation:${S}k${f} ${POSE_LOOP_S}s step-end ${phaseAt(POSE_LOOP_S)} infinite}@keyframes ${S}k${f}{${poseKeys(f)}}`,
  ).join('')
  const groups = Array.from({ length: FRAMES }, (_, f) => `<g class="${S}f${f}">${petParts(hue, f)}</g>`).join('')
  const hidden = Array.from({ length: FRAMES - 1 }, (_, f) => `.${S}f${f + 1}`).join(',')
  const all = Array.from({ length: FRAMES }, (_, f) => `.${S}f${f}`).join(',')
  const walk = `.${S}wk{animation:${S}wk ${WALK_S}s ease-in-out ${phaseAt(WALK_S, seat * 0.9)} infinite}@keyframes ${S}wk{0%,100%{transform:translateX(0)}50%{transform:translateX(${WALK}px)}}`
  return scoped(
    `pet${seat}:${w}`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${PET_VIEW}" width="${w}" height="${h}" shape-rendering="crispEdges" overflow="hidden"><style>${hidden}{opacity:0}${css}${walk}@media (prefers-reduced-motion: reduce){${all},.${S}wk{animation:none}}</style><g class="${S}wk">${groups}</g></svg>`,
  )
}

// ---------- The desk itself; $.state carries a copy for the pane to draw ----------

let helpers: Helper[] = []
let seats = 0
// The next body colour to hand out, in HUES order.
let nextHue = 0
let tickN = 0
let home = ''
let claudeDir = ''
let sessionId = ''
let off = false
// Ramzi's patch: Ben AI's "tasks-and-agents:hidden" (in every chat) is gone; the pane opens and
// closes per chat, and the switchboard's eye follows its marker (markPane in platform.ts).
// Ramzi's patch: "tasks-and-agents:band": false in switches.json hides the bar above the prompt in every
// chat; the pane's copy still draws.
let bandOn = true
let ticker: { cancel: () => void } | null = null
// Ramzi's patch: the slow clock for elapsed times, when a terminal pane last drew (0: never),
// and what was last written, so a timer writes only a value that changed.
let slow: { cancel: () => void } | null = null
let terminalPaneAt = 0
let lastHelpers = ''
let lastUsd: number | null | undefined
let poller: { cancel: () => void } | null = null
let switcher: { cancel: () => void } | null = null
const strangers = new Set<string>()

function toolWords(tool: string, connector: string) {
  const words = tool
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())
  // "slack_search_public" from Slack reads "Slack · search public".
  if (words.length > 1 && words[0] === connector.split(' ')[0]!.toLowerCase()) words.shift()
  return words.join(' ')
}

const base = (p: string) => p.split('/').filter(Boolean).pop() ?? p
const cut = (t: string, n: number) => (n <= 0 ? '' : t.length > n ? `${t.slice(0, Math.max(0, n - 1))}…` : t)
const oneLine = (t: string) => t.replace(/\s+/g, ' ').trim()

function folder(p: string) {
  const parts = p.split('/')
  parts.pop()
  const dir = parts.join('/')
  return tildePath(dir, home)
}

/** One tool call: its kind, a short label for the list, and plain words for the live line. */
function describe(tool: string, args: Record<string, unknown>): Step {
  const s = (k: string) => (typeof args[k] === 'string' ? oneLine(args[k] as string) : '')
  const file = (verb: string, kind: StepKind, key = 'file_path'): Step => {
    const p = typeof args[key] === 'string' ? (args[key] as string) : ''
    const name = base(p) || 'a file'
    return { kind, label: name, dim: p ? folder(p) : '', live: `${verb} ${name}` }
  }
  // Ramzi's patch: this mod's own plan tool reads as a list update, not as a connector.
  if (tool === PLAN_TOOL || tool === APP_PLAN) return { kind: 'Tool', label: 'Update its plan', dim: '', live: 'Updating its plan' }
  if (tool.startsWith('mcp__')) {
    const { server, name: toolName } = splitTool(tool)
    const name = connectorName(server, toolName)
    const words = toolWords(toolName.replace(/__/g, '_'), name)
    return { kind: 'Connector', label: `${name} · ${words}`, dim: '', live: `${name}: ${words}` }
  }
  switch (tool) {
    case 'Read':
      return file('Reading', 'File read')
    case 'Write':
      return file('Writing', 'File write')
    case 'Edit':
    case 'MultiEdit':
      return file('Editing', 'File write')
    case 'NotebookEdit':
      return file('Editing', 'File write', 'notebook_path')
    case 'Grep':
    case 'Glob': {
      const pat = s('pattern')
      const p = s('path')
      return {
        kind: 'File read',
        label: pat ? `Search "${cut(pat, 60)}"` : 'Search files',
        dim: p ? tildePath(p, home) : '',
        live: pat ? `Searching files for "${cut(pat, 40)}"` : 'Searching files',
      }
    }
    case 'Bash': {
      const label = s('description') || cut(s('command'), 80) || 'a command'
      return { kind: 'Command', label, dim: '', live: `Running: ${label}` }
    }
    case 'WebSearch':
      return { kind: 'Web', label: s('query') || 'web search', dim: '', live: `Searching the web: ${s('query')}` }
    case 'WebFetch': {
      let host = 'a web page'
      try {
        host = new URL(s('url')).host
      } catch {
        // Not a URL: keep the plain words.
      }
      return { kind: 'Web', label: host, dim: '', live: `Opening ${host}` }
    }
    case 'Skill':
      return { kind: 'Skill', label: s('skill') || 'a skill', dim: '', live: `Using the ${s('skill') || 'a'} skill` }
    case 'Agent':
    case 'Task':
      return {
        kind: 'Subagent',
        label: s('description') || 'Start a subagent',
        dim: '',
        live: s('description') ? `Starting a subagent: ${s('description')}` : 'Starting a subagent',
      }
    case 'SendMessage':
      return { kind: 'Subagent', label: 'Send a message', dim: '', live: 'Sending a message' }
    case 'TodoWrite':
      return { kind: 'Tool', label: 'Update its to-do list', dim: '', live: 'Updating its to-do list' }
    case 'ToolSearch':
      return { kind: 'Tool', label: 'Load tools', dim: '', live: 'Loading tools' }
    default:
      return { kind: 'Tool', label: tool, dim: '', live: `Using ${tool}` }
  }
}

function clockTime(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** "claude-opus-5-5" reads "Opus 5.5"; "haiku" reads "Haiku". */
function shortModel(model: string) {
  const hit = /(opus|sonnet|haiku|fable)(?:[-_ ](\d+))?(?:[-_.](\d+))?/i.exec(model)
  if (!hit) return model
  const fam = hit[1]![0]!.toUpperCase() + hit[1]!.slice(1).toLowerCase()
  return hit[2] ? `${fam} ${hit[2]}${hit[3] ? `.${hit[3]}` : ''}` : fam
}


const working = () => helpers.filter(hp => hp.phase === 'working').length

/** The next colour in order that no running helper wears; with all 8 taken, the next in order. */
function pickHue() {
  const used = new Set(helpers.filter(hp => hp.phase === 'working').map(hp => hp.hue % HUES.length))
  let hue = nextHue % HUES.length
  for (let i = 0; i < HUES.length; i += 1) {
    const h = (nextHue + i) % HUES.length
    if (!used.has(h)) {
      hue = h
      break
    }
  }
  nextHue = hue + 1
  return hue
}
const copy = (hp: Helper): Helper => ({
  ...hp,
  steps: hp.steps.map(st => ({ ...st })),
  todo: hp.todo.map(st => ({ ...st })),
  progress: hp.progress ? { ...hp.progress } : null,
})

async function log($: EngineInterface, line: string) {
  await appendLog($, NAME, line)
}

async function writeClock($: EngineInterface) {
  await $.state.set(CLOCK, { tick: tickN, now: await $.clock.now() })
}

// Ramzi's patch: the 300 ms tick moves only the terminal's pets, spinner and bars; it writes
// only while a terminal drew the pane lately, so a desktop-only session never redraws on it.
async function tick($: EngineInterface) {
  const now = await $.clock.now()
  if (!terminalPaneAt || now - terminalPaneAt > TERMINAL_HOLD_MS) return
  tickN += 1
  await $.state.set(CLOCK, { tick: tickN, now })
}

async function readCost($: EngineInterface) {
  try {
    const u = await $.session.usage()
    const usd = typeof u.cost?.usd === 'number' ? u.cost.usd : null
    // Ramzi's patch: the 2 s poll asks every time but writes only a changed total.
    if (usd === lastUsd) return
    lastUsd = usd
    await $.state.set(COST, { usd })
  } catch {
    // No ledger here: the tile stays hidden.
  }
}

async function poll($: EngineInterface) {
  if (!working()) return
  const list = await $.agent.list()
  const now = await $.clock.now()
  let changed = false
  for (const a of list) {
    const hp = helpers.find(x => x.id === a.id)
    if (!hp || hp.phase !== 'working') continue
    // The list may lag a turn's end; it only ever moves a card out of working.
    const next: HelperPhase | null =
      a.status === 'completed' || a.status === 'idle' ? 'done' : a.status === 'failed' || a.status === 'killed' ? 'failed' : null
    if (next) {
      hp.phase = next
      hp.endedAt = now
      changed = true
    }
    if (!hp.description && a.description) {
      hp.description = a.description
      changed = true
    }
  }
  if (changed) await publish($)
  else await readCost($)
}

function syncTimers($: EngineInterface) {
  if (working() && !off) {
    ticker ??= $.clock.every(TICK_MS, () => {
      void tick($).catch(() => undefined)
    })
    slow ??= $.clock.every(SLOW_MS, () => {
      void writeClock($).catch(() => undefined)
    })
    poller ??= $.clock.every(POLL_MS, () => {
      void poll($).catch(err => log($, `poll: ${String(err)}`))
    })
  } else {
    ticker?.cancel()
    slow?.cancel()
    poller?.cancel()
    ticker = null
    slow = null
    poller = null
  }
}

async function publish($: EngineInterface) {
  // Ramzi's patch: a write only when the cards changed; each one redraws the whole desktop app.
  const snap = helpers.map(copy)
  const key = JSON.stringify(snap)
  if (key !== lastHelpers) {
    lastHelpers = key
    await $.state.set(HELPERS, snap)
    await writeClock($)
  }
  await readCost($)
  // Ramzi's patch: no status line, cleared once at session.start rather than on every event,
  // since each call could redraw the app's footer.
  syncTimers($)
}

async function addHelper($: EngineInterface, id: string, description: string, type: string, model: string) {
  const known = helpers.find(hp => hp.id === id)
  if (known) {
    // Found first through its own tool calls: fill in what the spawn knows.
    if (description) known.description = description
    if (type) known.type = type
    if (model && !known.model) known.model = model
    await publish($)
    return
  }
  const now = await $.clock.now()
  helpers.push({
    id,
    description: description || 'Subagent',
    type: type || 'subagent',
    model,
    effort: '',
    phase: 'working',
    startedAt: now,
    endedAt: 0,
    count: 0,
    steps: [],
    tokens: 0,
    turnTokens: 0,
    hasUsage: false,
    cost: 0,
    turnCost: 0,
    ctx: 0,
    rawModel: model,
    fable: 0,
    turnFable: 0,
    seat: seats,
    hue: pickHue(),
    todo: [],
    progress: null,
  })
  seats += 1
  await publish($)
  // Ramzi's patch: a helper starting opens nothing; the pane opens at a session's start, or from /mods
  // or /tasks-agents.
}

/** A loop whose spawn this mod missed (a reload, a race): take it from $.agent.list(). */
async function adopt($: EngineInterface, id: string) {
  if (helpers.some(hp => hp.id === id) || strangers.has(id)) return
  const a = (await $.agent.list()).find(x => x.id === id)
  if (!a) {
    // The engine's own forks carry ids no list names: leave them out.
    strangers.add(id)
    return
  }
  await addHelper($, id, a.description, a.type, '')
}

async function noteTool($: EngineInterface, id: string, step: Step) {
  if (!helpers.some(x => x.id === id)) await adopt($, id)
  const hp = helpers.find(x => x.id === id)
  if (!hp) return
  hp.count += 1
  hp.steps = [...hp.steps, step].slice(-MAX_STEPS)
  // A teammate that finished a turn and picks up work again is working again.
  if (hp.phase !== 'working') {
    hp.phase = 'working'
    hp.endedAt = 0
  }
  await publish($)
}

async function noteStep($: EngineInterface, id: string, model: string, effort: string, usage: Usage | null) {
  if (!helpers.some(x => x.id === id)) await adopt($, id)
  const hp = helpers.find(x => x.id === id)
  if (!hp) return
  if (model) {
    hp.model = shortModel(model)
    hp.rawModel = model
  }
  if (effort) hp.effort = effort
  if (usage) {
    // Ramzi's patch: each request also adds its estimated cost and Fable tokens, and sets the context size.
    const m = usage.model || hp.rawModel
    const n = usageTotal(usage)
    hp.turnTokens += n
    hp.turnCost += costOf(m, usage)
    if (isFable(m)) hp.turnFable += n
    hp.ctx = contextOf(usage)
    hp.hasUsage = true
  }
  await publish($)
}

async function finish($: EngineInterface, id: string, phase: HelperPhase, usage: Usage | null) {
  const hp = helpers.find(x => x.id === id)
  if (!hp) return
  // The turn's own sum wins over the steps counted so far; its cost is the steps' when they were
  // priced one by one (Haiku's long-prompt rate is per request), else the turn's sum priced at once.
  const m = usage?.model || hp.rawModel
  hp.tokens += usage ? usageTotal(usage) : hp.turnTokens
  hp.fable += usage ? (isFable(m) ? usageTotal(usage) : 0) : hp.turnFable
  hp.cost += hp.turnCost > 0 || !usage ? hp.turnCost : costOf(m, usage)
  hp.turnTokens = 0
  hp.turnCost = 0
  hp.turnFable = 0
  if (usage) hp.hasUsage = true
  hp.phase = phase
  hp.endedAt = await $.clock.now()
  await publish($)
}

// ---------- Ramzi's patch: a subagent's own progress, for its card bar ----------

const STEP_TOOL = 'mcp__tasks-and-agents__step'
// Added to every subagent's brief at its spawn (see agent.spawn for why not prompt.compose).
const STEP_PROMPT =
  'Report progress with mcp__tasks-and-agents__step: now, done 0, total (3-8) and steps (each step\'s name, a few words); then done each time a step finishes.'
const MAX_REPORTED = 50

/** The helper a subagent's call belongs to, adopted from $.agent.list() when its spawn was missed. */
async function helperOf($: EngineInterface, id: string) {
  if (!helpers.some(x => x.id === id)) await adopt($, id)
  return helpers.find(x => x.id === id)
}

/**
 * Ramzi's patch: the steps a card lists: the subagent's own task list when it keeps one, else the
 * steps its reports counted, named by its first call's steps and its notes ("Step 4" for one never named). No AI cost:
 * the names come from what it already sends.
 */
function stepsOf(hp: Helper): { text: string; status: PlanStatus }[] {
  if (hp.todo.length) return hp.todo.map(st => ({ text: st.text, status: st.status }))
  const pr = hp.progress
  if (!pr) return []
  const all = hp.phase === 'done'
  return Array.from({ length: pr.total }, (_, i) => ({
    text: hp.reported?.[i] || `Step ${i + 1}`,
    status: all || i < pr.done ? ('completed' as const) : i === pr.done && hp.phase === 'working' ? ('in_progress' as const) : ('pending' as const),
  }))
}

/** A report or a list update means the subagent is at work, as a tool call does. */
function wake(hp: Helper) {
  if (hp.phase === 'working') return
  hp.phase = 'working'
  hp.endedAt = 0
}

function setTodo(hp: Helper, list: StepIn[]) {
  hp.todo = list.map(st => ({ text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) }))
  const now = list.find(st => st.status === 'in_progress')
  hp.progress = list.length ? { done: doneCount(list), total: list.length, live: !!now, note: now?.text ?? '' } : null
}

/** The step tool: { done, total, note?, steps? } fills the calling subagent's card bar. */
async function stepFromTool($: EngineInterface, id: string, args: Record<string, unknown>) {
  const total = typeof args.total === 'number' ? Math.round(args.total) : NaN
  const done = typeof args.done === 'number' ? Math.round(args.done) : NaN
  if (!(total >= 1) || !(done >= 0)) return 'Not noted: send done (0 or more) and total (1 or more) as numbers.'
  const t = Math.min(MAX_REPORTED, total)
  const d = Math.min(t, done)
  const hp = await helperOf($, id)
  if (!hp) return 'Noted.'
  const note = typeof args.note === 'string' ? cut(oneLine(args.note), 80) : ''
  hp.progress = { done: d, total: t, live: d < t, note }
  // Ramzi's patch: the first call's steps name every step at once, so none is left as "Step 3" when a
  // later report skips its note; a note still names the step it starts.
  if (Array.isArray(args.steps) && args.steps.length) hp.reported = args.steps.slice(0, MAX_REPORTED).map(x => cut(oneLine(String(x)), 80))
  if (note && d < t) {
    const named = (hp.reported ?? []).slice(0, t)
    named[d] = note
    hp.reported = named
  }
  wake(hp)
  await publish($)
  return `Noted: ${d} of ${t} steps done.`
}

/** A subagent's plan tool call: its card keeps the list, the main chat's band never sees it. */
async function subPlanFromTool($: EngineInterface, id: string, args: Record<string, unknown>) {
  const steps = planSteps(args)
  if (typeof steps === 'string') return steps
  const hp = await helperOf($, id)
  if (!hp) return 'Plan noted.'
  setTodo(hp, steps)
  wake(hp)
  await publish($)
  return `Plan saved to your card: ${doneCount(steps)} of ${steps.length} steps done.`
}

/** A subagent's TodoWrite, Task tools or update_plan, once the engine answered, update its card. */
async function subList($: EngineInterface, id: string, tool: string, args: Record<string, unknown>, r: unknown) {
  const res = (r as { result?: unknown; isError?: boolean; deny?: string } | undefined) ?? {}
  if (res.deny || res.isError) return
  const hp = await helperOf($, id)
  if (!hp) return
  const cur: StepIn[] = hp.todo.map(st => ({ ...st }))
  const list = listAfter(tool, args, res.result, cur, cur)
  if (!list) return
  setTodo(hp, list)
  await publish($)
}

async function setOff($: EngineInterface, value: boolean) {
  if (value === off) return
  off = value
  await $.state.set(OFF, off)
  if (off) {
    $.ui.status(undefined)
    await closePane($)
  }
  syncTimers($)
  syncShimmer($)
  // Ramzi's patch: off moves its tools behind ToolSearch and on brings them back, from the next turn.
  $.ui.invalidate('tool.describe')
}

// Ramzi's patch: the key for the bar above the prompt; it is written only as false, shown deletes it.
const BAND_KEY = `${NAME}:band`
// The engine's session.start says nothing of why it fired, and it fires again at a reload and a
// resume: so a chat's first start is the one that finds no .started-<mod>-<sid> marker, which it then
// leaves. A fork has a new session id, so it counts as new.
async function offAtStart($: EngineInterface, sid: string) {
  if (!sid) return
  const mark = `${claudeDirOf($)}/mods/.started-${NAME}-${sid}`
  if (await $.fs.exists(mark).catch(() => true)) return
  await mkdirs($, `${claudeDirOf($)}/mods`)
  await $.fs.write(mark, '')
  const json = await readSwitches($)
  if (json && json[NAME] !== false) await writeSwitches($, { ...json, [NAME]: false })
}

async function readSwitch($: EngineInterface) {
  try {
    // Ramzi's patch: a broken file (null) changes nothing: it never turns the mod off, nor on.
    if (await inVsCode($)) return await setOff($, true)
    const json = await readSwitches($)
    if (!json) return
    // Ramzi's patch: the bar above the prompt can be hidden on its own.
    const nowBand = json[BAND_KEY] !== false
    if (nowBand !== bandOn) {
      bandOn = nowBand
      await $.state.set(BAND, bandOn)
      syncShimmer($)
    }
    await setOff($, json[NAME] === false)
  } catch {
    // A broken file never turns the mod off.
  }
}

// Ramzi's patch: the pane's Hide closes it in this chat only, and so does the switch going off.
async function closePane($: EngineInterface) {
  await $.ui.close({ id: PANE }).catch(() => undefined)
  await markPane($, NAME, false).catch(err => log($, `pane mark: ${String(err)}`))
}

// Ramzi's patch: the pane's eye-and-chat button; read, change, write the whole file, so
// every chat sees the choice within 3 s.
async function setBand($: EngineInterface, value: boolean) {
  try {
    const json = await readSwitches($)
    if (!json) throw new Error('switches.json is unreadable or not JSON')
    if (value) delete json[BAND_KEY]
    else json[BAND_KEY] = false
    await writeSwitches($, json)
  } catch (err) {
    await log($, `save band: ${String(err)}`)
  }
  bandOn = value
  await $.state.set(BAND, bandOn)
  syncShimmer($)
  // Ramzi's patch: redraw the bar above the chat and the pane at once, not on their next own redraw.
  $.ui.invalidate('ui.render')
}

// Ramzi's patch: what each band, eye and steps-arrow control does, for a terminal Button's press and
// the desktop's click layer alike. A card's steps arrow is `steps-<id>` in the terminal and
// `bar-steps-<id>` on the desktop; false: not one of these.
async function bandPress($: EngineInterface, element: string): Promise<boolean> {
  const steps = /^(?:bar-)?steps-(.+)$/.exec(element)?.[1]
  if (element === 'band-hide') await setBand($, false)
  else if (element === 'band-toggle') await setBand($, !bandOn)
  else if (steps !== undefined) await toggleIn($, 'open', steps)
  else return false
  return true
}

// Ramzi's patch: an open writes the marker here, since a ui.open hook does not hear an open its own
// timer makes (the switchboard's request).
async function openPane($: EngineInterface) {
  await $.ui.open({ id: PANE, title: TITLE })
  await markPane($, NAME, true).catch(err => log($, `pane mark: ${String(err)}`))
}

async function switchPoll($: EngineInterface) {
  await readSwitch($)
  // Ramzi's patch: the switchboard's eye asks to open or close the pane in this chat; an open
  // request is used up, and opens nothing, while the mod is off.
  await servePane(
    $,
    NAME,
    PANE,
    () => (off ? Promise.resolve() : openPane($)),
    () => closePane($),
  ).catch(err => log($, `pane request: ${String(err)}`))
}

// ---------- The plan: one list per chat, shared with context-inventory through a file ----------

const PLAN_TOOL = 'mcp__tasks-and-agents__plan'
const MIRRORED = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate'])
// Ramzi's patch: the Claude desktop app keeps Claude's task list in its own tools, so the bar
// follows them; once one is seen, its own nudges stop, since the app already asks for a list.
const APP_PLAN = 'mcp__ccd_turn__update_plan'
const APP_WRAP = 'mcp__ccd_turn__wrap_up'
let appPlanSeen = false
// Ramzi's patch: whether the engine has asked for the plan tool's description this session.
let planDescribed = false
// Ramzi's patch: the to-do list is in the Tasks pane now, and the nudges say Tasks and Agents.
const PLAN_PROMPT =
  'Where the app gives you mcp__ccd_turn__update_plan, that is your to-do list and it feeds this progress bar: keep using it and never call mcp__tasks-and-agents__plan. Otherwise: ' +
  'Your to-do list is the mcp__tasks-and-agents__plan tool (this app has no TodoWrite). The user watches it as a progress bar. ' +
  'For any task that needs 2 or more steps or tool calls, call it first, before other tools, with every step in order and the first one in_progress. ' +
  'Call it again with the full list each time a step finishes or a new one starts. Mark the last step completed before your final answer. ' +
  'When you write a plan for the user to approve, save its steps with the tool too, all pending, so the plan shows in the bar and the Tasks pane. ' +
  'A step that launches subagents is one step. Skip it only for a one-line answer with no tool calls.'
// Main-chat tool calls in a turn before the nudge to make a plan.
const NUDGE_AFTER = 1
// Tool calls since the last plan update before the nudge to tick it.
const STALE_AFTER = 8
const NUDGE_NEW =
  'Tasks and Agents: you have no plan for this task yet. Call mcp__tasks-and-agents__plan now with every step in order, so the user sees your progress.'
const NUDGE_CONT =
  'Tasks and Agents: the plan has not changed this turn. If this is a new task, call mcp__tasks-and-agents__plan with its steps. If it carries on the last one, send the updated list.'
const NUDGE_STALE =
  'Tasks and Agents: the plan has not changed in a while. If a step finished, call mcp__tasks-and-agents__plan with the full list now.'
const STATUSES: readonly PlanStatus[] = ['pending', 'in_progress', 'completed']
const SHIMMER_MS = 350
// How long a finished plan stays at 100% before the band goes away.
const DONE_HOLD_MS = 20_000
const BAR_FALLBACK = 30

type PlanStep = { text: string; status: PlanStatus; doneAt?: string; id?: string }
type Plan = { title: string; steps: PlanStep[]; updatedAt: string }
type StepIn = { text: string; status: PlanStatus; id?: string }

let plan: Plan | null = null
// True once every step is done; a list with work left in it starts the next plan.
let planDone = false
let planShown = false
let shimmer: { cancel: () => void } | null = null
let holdTimer: { cancel: () => void } | null = null
let shimN = 0
// Set by each terminal drawing of the band; the shimmer clock writes a tick only after one.
let terminalBand = false
// The plan nudge: main-chat tool calls this turn, and whether a plan came in.
let turnCalls = 0
let turnPlanned = false
let nudged = false
let sincePlan = 0
let staleNudged = false

// A short reminder after a tool's result, read by the model only.
function withNudge<R>(r: R): R {
  if (appPlanSeen) return r
  turnCalls++
  sincePlan++
  const live = !!plan && !planDone && plan.steps.length > 0
  let note: string | null = null
  if (!turnPlanned && !nudged && turnCalls >= NUDGE_AFTER) {
    nudged = true
    note = live ? NUDGE_CONT : NUDGE_NEW
  } else if (live && !staleNudged && sincePlan >= STALE_AFTER) {
    staleNudged = true
    note = NUDGE_STALE
  }
  if (!note || !r || typeof r !== 'object' || 'deny' in (r as object)) return r
  const had = (r as { context?: readonly string[] }).context ?? []
  return { ...r, context: [...had, note] }
}
let stateDirMade = false

const planPath = () => `${claudeDir}/mods-state/plan-${sessionId}.json`
const doneCount = (steps: { status: PlanStatus }[]) => steps.filter(st => st.status === 'completed').length
const isStatus = (v: unknown): v is PlanStatus => typeof v === 'string' && (STATUSES as readonly string[]).includes(v)

async function writePlan($: EngineInterface) {
  if (!plan || !sessionId || !home) return
  try {
    if (!stateDirMade) {
      await mkdirs($, `${claudeDirOf($)}/mods-state`)
      stateDirMade = true
    }
    const body = {
      title: plan.title,
      steps: plan.steps.map(st => ({ text: st.text, status: st.status, ...(st.doneAt ? { doneAt: st.doneAt } : {}) })),
      updatedAt: plan.updatedAt,
    }
    await $.fs.write(planPath(), `${JSON.stringify(body, null, 2)}\n`)
  } catch (err) {
    await log($, `write plan: ${String(err)}`)
  }
}

async function drawPlan($: EngineInterface) {
  const value: BandPlan | null = plan
    ? { title: plan.title, steps: plan.steps.map(st => ({ text: st.text, status: st.status })), shown: planShown }
    : null
  await $.state.set(PLAN, value)
  syncShimmer($)
}

/** The shimmer clock runs only while a shown plan has a step in progress. */
function syncShimmer($: EngineInterface) {
  // Ramzi's patch: only the band above the prompt shimmers, so a hidden band needs no clock.
  const need = !off && bandOn && planShown && !!plan?.steps.some(st => st.status === 'in_progress')
  if (need) {
    // Ramzi's patch: the tick moves only the terminal's text shimmer; the desktop animates in
    // CSS, and each needless tick redrew it. A tick is written only while a terminal band draws.
    if (!shimmer) terminalBand = true
    shimmer ??= $.clock.every(SHIMMER_MS, () => {
      if (!terminalBand) return
      terminalBand = false
      shimN += 1
      void $.state.set(SHIM, shimN).catch(() => undefined)
    })
  } else {
    shimmer?.cancel()
    shimmer = null
  }
}

function say($: EngineInterface, text: string) {
  try {
    $.ui.toast(cut(text, 140))
  } catch {
    // A toast is only a hint.
  }
}

/** Takes a whole new list, keeps done times, toasts what just finished, and saves. */
async function applyPlan($: EngineInterface, title: string | undefined, incoming: StepIn[]) {
  const now = new Date(await $.clock.now()).toISOString()
  const allDone = incoming.length > 0 && incoming.every(st => st.status === 'completed')
  // A list with work left in it after a finished plan is a new plan.
  const fresh = !plan || (planDone && !allDone)
  const old = fresh ? [] : plan!.steps
  const used = new Set<number>()
  const match = (st: StepIn) => {
    const i = old.findIndex((o, k) => !used.has(k) && (st.id ? o.id === st.id : o.text === st.text))
    if (i >= 0) used.add(i)
    return i >= 0 ? old[i] : undefined
  }
  const justDone: string[] = []
  const steps: PlanStep[] = incoming.map(st => {
    const was = match(st)
    const step: PlanStep = { text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) }
    if (st.status === 'completed') {
      step.doneAt = was?.status === 'completed' && was.doneAt ? was.doneAt : now
      if (was?.status !== 'completed' && !fresh) justDone.push(st.text)
    }
    return step
  })
  const wasDone = planDone && !fresh
  plan = { title: title?.trim() || (fresh ? 'Plan' : plan!.title), steps, updatedAt: now }
  planDone = allDone
  if (!steps.length) planShown = false
  else if (allDone && !wasDone) {
    planShown = true
    say($, steps.length === 1 ? 'All steps done.' : `All ${steps.length} steps done.`)
    holdTimer?.cancel()
    holdTimer = $.clock.after(DONE_HOLD_MS, () => {
      holdTimer = null
      planShown = false
      void drawPlan($).catch(err => log($, `hide plan: ${String(err)}`))
    })
  } else if (!allDone) {
    planShown = true
    holdTimer?.cancel()
    holdTimer = null
    if (justDone.length) say($, `Done: ${justDone.join(', ')}`)
  }
  await writePlan($)
  await drawPlan($)
}

/** The plan tool's steps, checked; a string says what is wrong. Ramzi's patch: shared with subagents' cards. */
function planSteps(args: Record<string, unknown>): StepIn[] | string {
  const raw = args.steps
  if (!Array.isArray(raw)) return 'Plan not saved: send steps as a list of { text, status }.'
  const steps: StepIn[] = []
  for (const st of raw as unknown[]) {
    const o = (st && typeof st === 'object' ? st : {}) as Record<string, unknown>
    const text = typeof o.text === 'string' ? oneLine(o.text) : ''
    if (!text) return 'Plan not saved: every step needs its text.'
    if (!isStatus(o.status)) return `Plan not saved: "${cut(text, 40)}" needs a status of pending, in_progress or completed.`
    steps.push({ text, status: o.status })
  }
  return steps
}

/** The plan tool's own call: check the input, save it, answer in one line. */
async function planFromTool($: EngineInterface, args: Record<string, unknown>) {
  const steps = planSteps(args)
  if (typeof steps === 'string') return steps
  await applyPlan($, typeof args.title === 'string' ? oneLine(args.title) : undefined, steps)
  return `Plan saved: ${doneCount(steps)} of ${steps.length} steps done.`
}

/**
 * The steps after one call to the app's list tools: update_plan sends the whole list (items),
 * or moves it on (advance, done, start, numbered from 1); wrap_up closes it.
 */
function appSteps(cur: StepIn[], tool: string, args: Record<string, unknown>): StepIn[] | null {
  // Ramzi's patch: the end of a turn ticks off the step under way only when no step waits after it, as
  // the app's own list does; a turn that ends with steps still pending (work handed to subagents or
  // sessions) leaves the list as it stands, never a false 100%.
  if (tool === APP_WRAP) return cur.length && !cur.some(st => st.status === 'pending') ? cur.map(st => ({ ...st, status: 'completed' as PlanStatus })) : null
  if (Array.isArray(args.items)) {
    const out: StepIn[] = []
    for (const it of args.items as unknown[]) {
      const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>
      const text = typeof o.content === 'string' ? oneLine(o.content) : ''
      if (text) out.push({ text, status: isStatus(o.status) ? o.status : 'pending' })
    }
    return out
  }
  if (!cur.length) return null
  const steps = cur.map(st => ({ ...st }))
  for (const n of Array.isArray(args.done) ? (args.done as unknown[]) : []) {
    const st = typeof n === 'number' ? steps[n - 1] : undefined
    if (st) st.status = 'completed'
  }
  if (args.advance === true) {
    const i = steps.findIndex(st => st.status === 'in_progress')
    if (i >= 0) steps[i]!.status = 'completed'
    const j = steps.findIndex((st, k) => k > i && st.status === 'pending')
    if (j >= 0) steps[j]!.status = 'in_progress'
  }
  const start = typeof args.start === 'number' ? steps[args.start - 1] : undefined
  if (start) {
    for (const st of steps) if (st.status === 'in_progress') st.status = 'pending'
    start.status = 'in_progress'
  }
  return steps
}

/**
 * The list after one TodoWrite, TaskCreate, TaskUpdate or update_plan call; null leaves it as it is.
 * `current` is the list still under way (a new task joins it), `all` every step kept.
 * Ramzi's patch: one function for the main chat's plan and each subagent's card.
 */
function listAfter(tool: string, args: Record<string, unknown>, result: unknown, current: StepIn[], all: StepIn[]): StepIn[] | null {
  if (tool === APP_PLAN || tool === APP_WRAP) return appSteps(all, tool, args)
  if (tool === 'TodoWrite') {
    const todos = Array.isArray(args.todos) ? (args.todos as unknown[]) : []
    const steps: StepIn[] = []
    for (const t of todos) {
      const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
      const text = typeof o.content === 'string' ? oneLine(o.content) : ''
      if (text) steps.push({ text, status: isStatus(o.status) ? o.status : 'pending' })
    }
    return steps
  }
  if (tool === 'TaskCreate') {
    const text = typeof args.subject === 'string' ? oneLine(args.subject) : ''
    if (!text) return null
    const out = (result ?? {}) as { task?: { id?: unknown } }
    const id = typeof out.task?.id === 'string' ? out.task.id : undefined
    return [...current, { text, status: 'pending', ...(id ? { id } : {}) }]
  }
  // TaskUpdate: find the task by its id; an unknown one with a subject joins the list.
  const id = typeof args.taskId === 'string' ? args.taskId : ''
  const list = all.map(st => ({ ...st }))
  const i = list.findIndex(st => st.id === id)
  const subject = typeof args.subject === 'string' ? oneLine(args.subject) : ''
  if (args.status === 'deleted') return i >= 0 ? list.filter((_, k) => k !== i) : null
  const status = isStatus(args.status) ? args.status : undefined
  if (i < 0) return subject ? [...current, { text: subject, status: status ?? 'pending', id }] : null
  list[i] = { ...list[i]!, ...(subject ? { text: subject } : {}), ...(status ? { status } : {}) }
  return list
}

/** TodoWrite, TaskCreate and TaskUpdate on the main chat feed the same plan. */
async function mirror($: EngineInterface, tool: string, args: Record<string, unknown>, r: unknown) {
  const res = (r as { result?: unknown; isError?: boolean; deny?: string } | undefined) ?? {}
  if (res.deny || res.isError) return
  const kept = (steps: PlanStep[]): StepIn[] => steps.map(st => ({ text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) }))
  const current = plan && !planDone ? kept(plan.steps) : []
  const all = plan ? kept(plan.steps) : []
  const list = listAfter(tool, args, res.result, current, all)
  if (list) await applyPlan($, undefined, list)
}

/** A reload or resume carries on with the plan this chat already saved. */
async function loadPlan($: EngineInterface) {
  if (plan || !sessionId || !home) return
  try {
    if (!(await $.fs.exists(planPath()))) return
    const json = JSON.parse(String(await $.fs.read(planPath()))) as { title?: unknown; steps?: unknown; updatedAt?: unknown }
    const steps: PlanStep[] = (Array.isArray(json.steps) ? (json.steps as Record<string, unknown>[]) : [])
      .filter(st => st && typeof st.text === 'string' && isStatus(st.status))
      .map(st => ({ text: String(st.text), status: st.status as PlanStatus, ...(typeof st.doneAt === 'string' ? { doneAt: st.doneAt } : {}) }))
    plan = {
      title: typeof json.title === 'string' && json.title ? json.title : 'Plan',
      steps,
      updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : '',
    }
    planDone = steps.length > 0 && steps.every(st => st.status === 'completed')
    planShown = steps.length > 0 && !planDone
    await drawPlan($)
  } catch (err) {
    await log($, `load plan: ${String(err)}`)
  }
}

async function toggleIn($: EngineInterface, field: 'open' | 'folded', id: string) {
  const { value = { open: [], folded: [] } } = await $.state.get(VIEW)
  const list = value[field]
  const nextList = list.includes(id) ? list.filter(x => x !== id) : [...list, id]
  await $.state.set(VIEW, { ...value, [field]: nextList })
}

// ---------- Drawing ----------


/**
 * The terminal bar: one thick row, full when over. Ramzi's patch: with a known progress it fills
 * to done/total (█) with the step under way shaded (▓); with none, a short shaded piece (▒)
 * slides along the track, with no solid block, so it never reads as a percentage.
 */
// Four runs: dim, coloured, coloured, dim.
function barParts(phase: HelperPhase, w: number, tick: number, seat: number, pr: HelperProgress | null): [string, string, string, string] {
  if (phase !== 'working') return ['', '█'.repeat(w), '', '']
  if (pr) {
    const fill = Math.round((w * pr.done) / pr.total)
    const live = pr.live && pr.done < pr.total ? Math.max(1, Math.round((w * (pr.done + 1)) / pr.total) - fill) : 0
    return ['', '█'.repeat(fill), '▓'.repeat(live), '░'.repeat(Math.max(0, w - fill - live))]
  }
  const piece = Math.max(3, Math.floor(w / 6))
  const span = w + piece
  const head = ((tick + seat * 5 + piece) % span) - piece
  const from = Math.max(0, head)
  const to = Math.min(w, head + piece)
  return ['░'.repeat(from), '', '▒'.repeat(Math.max(0, to - from)), '░'.repeat(w - Math.max(from, to))]
}

// ---------- Sparkle bars: SVG for the desktop ----------

const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif"
const CELL = 3

// Fixed noise, so the sparkles sit still between redraws and only their CSS twinkle moves.
const noise = (x: number, y: number) => {
  const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return v - Math.floor(v)
}
const xml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
const fitPx = (s: string, size: number, max: number) => {
  if (textPx(s, size) <= max) return s
  let out = ''
  for (const ch of s) {
    if (textPx(`${out}${ch}…`, size) > max) break
    out += ch
  }
  return `${out}…`
}

// Ramzi's patch: the desktop app puts these drawings inline in one page, where every id, class
// and keyframe name is shared with the app and with the other drawings. Fixed names ("hdb-c",
// ".s0", "@keyframes tw") let one drawing's clip or style land on another's sparkles, which then
// float outside their track. Each drawing writes S where a name goes; scoped() swaps it for a
// short hash of where it is drawn and what it draws, so no two drawings share a name.
const S = '<#>'

function scoped(where: string, svg: string): string {
  let h = 0x811c9dc5
  const key = `${where}|${svg}`
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0
  return svg.split(S).join(`hd${h.toString(36)}-`)
}

/**
 * Ramzi's patch: the desktop redraws these pictures several times a second (the card clock, the
 * plan), and every redraw restarts their CSS animations from zero, so they jittered together.
 * Each animation now starts at the phase the wall clock says it has reached, so a redraw picks
 * up where the last drawing was and is invisible.
 */
// The engine's clock ($.clock.now), read at the start of each drawing, so tests draw the same.
let wallMs = 0
const phaseAt = (dur: number, offset = 0) => `-${(((wallMs / 1000) + offset) % dur).toFixed(2)}s`
/** Twinkle classes s0 to s3, out of phase; `slow` for a finished bar. */
const twinkleCss = (slow: boolean) => {
  const [d0, d1, d2, d3] = slow ? [3.2, 3.8, 4.4, 3.5] : [2.1, 2.7, 1.8, 3.1]
  return (
    `.${S}s0{animation:${S}tw ${d0}s ease-in-out ${phaseAt(d0)} infinite}` +
    `.${S}s1{animation:${S}tw ${d1}s ease-in-out ${phaseAt(d1, 0.7)} infinite}` +
    `.${S}s2{animation:${S}tw ${d2}s ease-in-out ${phaseAt(d2, 1.3)} infinite}` +
    `.${S}s3{animation:${S}tw ${d3}s ease-in-out ${phaseAt(d3, 0.4)} infinite}` +
    `@keyframes ${S}tw{0%,100%{opacity:.95}50%{opacity:${slow ? 0.55 : 0.15}}}`
  )
}

/** Dither squares over `w` by `h` pixels: sparse at the left, dense at the right. */
function sparkles(w: number, h: number, size: number, base: number, rise: number, salt = 0): string {
  const cols = Math.floor(w / CELL)
  const rows = Math.max(1, Math.floor(h / CELL))
  const out: string[] = []
  for (let c = 0; c < cols; c++) {
    const density = base + rise * Math.pow(c / Math.max(1, cols), 1.3)
    for (let r = 0; r < rows; r++) {
      if (noise(c + salt, r) < density) {
        out.push(`<rect class="${S}s${Math.floor(noise(r, c + salt) * 4)}" x="${c * CELL + 0.5}" y="${r * CELL + (h - rows * CELL) / 2 + 0.5}" width="${size}" height="${size}"/>`)
      }
    }
  }
  return out.join('')
}

/** A colour between `a` and `b`, both #rrggbb; `t` from 0 to 1. */
function mix(a: string, b: string, t: number): string {
  const at = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2].map(i => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`
}

const BAND_H = 24
const TRACK_H = 14

/** The task bar above the prompt, one drawing: dot, title, purple gradient track, ticks, Tasks pill, percent. */
function bandSvg(p: BandPlan, W: number, where = 'band'): string {
  // Ramzi's patch: the bar above the chat animates as the Tasks pane's does: sparkles, the sweep and
  // the step under way fading. The app redraws everything above the prompt on its own schedule, and
  // each redraw restarts them at the clock's phase (phaseAt); the jitter once blamed on that, and the
  // stray specks blamed on the sparkles, were the monitor's.
  const n = p.steps.length
  const done = doneCount(p.steps)
  const ratio = n ? done / n : 0
  const title = fitPx(p.title, 13, Math.max(60, W * 0.35))
  const percent = `${Math.round(ratio * 100)}%`
  const barX = Math.round(14 + textPx(title, 13) + 12)
  const barW = Math.max(60, W - barX - 44)
  const y0 = (BAND_H - TRACK_H) / 2
  const fillW = Math.round(barW * ratio)
  // The step in progress glows softly from the fill to that step's end.
  const live = p.steps.some(st => st.status === 'in_progress')
  const liveW = live ? Math.round((barW * Math.min(n, done + 1)) / n) - fillW : 0
  const ticks: string[] = []
  for (let i = 1; i < n; i++) {
    const x = Math.round((barW * i) / n)
    if (x > fillW + 3) ticks.push(`<rect x="${x}" y="${TRACK_H / 2 - 4}" width="1.5" height="8" rx="0.75"/>`)
  }
  const label = `Tasks ${done}/${n}`
  const pillW = Math.round(18 + label.length * 6.4)
  const pillX = Math.max(0, Math.min(barW - pillW, fillW - pillW))
  const finished = n > 0 && done === n
  // Ramzi's patch: every name scoped (see scoped), and overflow hidden so nothing draws past the box.
  return scoped(where, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAND_H}" viewBox="0 0 ${W} ${BAND_H}" overflow="hidden">
<style>
.${S}tt{fill:#1f1f1f}.${S}pc{fill:#6b6b6b}.${S}k{fill:#ece9fb}.${S}tk{fill:#c9c2f0}
@media (prefers-color-scheme: dark){.${S}tt{fill:#ececec}.${S}pc{fill:#a3a3a3}.${S}k{fill:#2a2640}.${S}tk{fill:#4c4470}}
${twinkleCss(finished)}
.${S}lv{animation:${S}gl 1.6s ease-in-out ${phaseAt(1.6)} infinite}@keyframes ${S}gl{0%,100%{opacity:.18}50%{opacity:.5}}
.${S}sh{animation:${S}sw 2.6s linear ${phaseAt(2.6)} infinite}@keyframes ${S}sw{from{transform:translateX(-70px)}to{transform:translateX(${fillW}px)}}
@media (prefers-reduced-motion: reduce){.${S}s0,.${S}s1,.${S}s2,.${S}s3,.${S}lv,.${S}sh{animation:none}}
</style>
<defs>
<linearGradient id="${S}g" x1="0" x2="1"><stop offset="0" stop-color="${P_LIGHT}"/><stop offset=".55" stop-color="${P_MID}"/><stop offset="1" stop-color="${P_DEEP}"/></linearGradient>
<linearGradient id="${S}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="${S}c"><rect width="${barW}" height="${TRACK_H}" rx="${TRACK_H / 2}"/></clipPath>
<clipPath id="${S}f"><rect width="${fillW}" height="${TRACK_H}"/></clipPath>
</defs>
<circle cx="5" cy="${BAND_H / 2}" r="4" fill="${P_DEEP}"/>
<text class="${S}tt" x="14" y="${BAND_H / 2 + 4.5}" font-family="${FONT}" font-size="13" font-weight="600">${xml(title)}</text>
<g transform="translate(${barX},${y0})">
<rect class="${S}k" width="${barW}" height="${TRACK_H}" rx="${TRACK_H / 2}"/>
<g clip-path="url(#${S}c)">
${liveW > 0 ? `<rect class="${S}lv" x="${fillW}" width="${liveW}" height="${TRACK_H}" fill="${P_MID}"/>` : ''}
${fillW > 0 ? `<rect width="${fillW}" height="${TRACK_H}" fill="url(#${S}g)"/>` : ''}
<g clip-path="url(#${S}f)" fill="#ffffff">${sparkles(fillW, TRACK_H, 1.6, 0.12, 0.4)}</g>
${fillW > 0 && !finished ? `<g clip-path="url(#${S}f)"><rect class="${S}sh" width="70" height="${TRACK_H}" fill="url(#${S}s)"/></g>` : ''}
<g class="${S}tk">${ticks.join('')}</g>
</g>
<rect x="${pillX}" width="${pillW}" height="${TRACK_H}" rx="${TRACK_H / 2}" fill="${P_DEEP}"/>
<rect x="${pillX + pillW / 2}" width="${pillW / 2}" height="${TRACK_H}" fill="${P_DEEP}"/>
<text x="${pillX + pillW / 2}" y="${TRACK_H / 2 + 4}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="600" fill="#ffffff">${xml(label)}</text>
</g>
<text class="${S}pc" x="${W - 4}" y="${BAND_H / 2 + 4.5}" text-anchor="end" font-family="${FONT}" font-size="12.5" font-variant-numeric="tabular-nums">${percent}</text>
</svg>`)
}

const CARD_BAR_H = 10
// Segment ticks on a card bar up to this many steps; past it they would crowd.
const CARD_TICKS_MAX = 24

/**
 * One thick sparkle bar per subagent card. Ramzi's patch: the bar shows real progress. With the
 * subagent's own task list or step reports it fills to done/total, the step under way glowing
 * softly up to its end, as the band above the chat does. With neither it is indeterminate: a thin
 * track with a small soft pulse gliding along it, no fill, so it cannot read as a percentage (Ben
 * AI's full-width bar read as "about 75%, forever"). Done fills the bar; failed fills it red.
 */
function cardBarSvg(phase: HelperPhase, color: string, W: number, seat: number, pr: HelperProgress | null): string {
  // Ramzi's patch: names scoped per drawing (see scoped), not "hdc<seat>", and the box clips.
  const H = CARD_BAR_H
  const working = phase === 'working'
  if (working && !pr) {
    const pw = Math.max(18, Math.round(W * 0.14))
    return scoped(`card${seat}`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" overflow="hidden">
<style>
.${S}go{animation:${S}go 3.6s ease-in-out ${phaseAt(3.6)} infinite}@keyframes ${S}go{0%,100%{transform:translateX(0)}50%{transform:translateX(${W - pw}px)}}
.${S}pu{animation:${S}pu 1.8s ease-in-out ${phaseAt(1.8)} infinite}@keyframes ${S}pu{0%,100%{opacity:.45}50%{opacity:.95}}
@media (prefers-reduced-motion: reduce){.${S}go,.${S}pu{animation:none}}
</style>
<defs>
<linearGradient id="${S}p" x1="0" x2="1"><stop offset="0" stop-color="${color}" stop-opacity="0"/><stop offset=".5" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>
</defs>
<rect y="${H / 2 - 1}" width="${W}" height="2" rx="1" fill="${color}" opacity=".22"/>
<g class="${S}go"><rect class="${S}pu" y="${H / 2 - 2}" width="${pw}" height="4" rx="2" fill="url(#${S}p)"/></g>
</svg>`)
  }
  const fill = phase === 'failed' ? BAD : color
  const fillW = working && pr ? Math.round((W * pr.done) / pr.total) : W
  const liveW = working && pr && pr.live && pr.done < pr.total ? Math.round((W * (pr.done + 1)) / pr.total) - fillW : 0
  const ticks: string[] = []
  if (working && pr && pr.total <= CARD_TICKS_MAX) {
    for (let i = 1; i < pr.total; i++) {
      const x = Math.round((W * i) / pr.total)
      if (x > fillW + 2) ticks.push(`<rect x="${x}" y="2" width="1.5" height="${H - 4}" rx="0.75"/>`)
    }
  }
  return scoped(`card${seat}`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" overflow="hidden">
<style>
${twinkleCss(!working)}
.${S}lv{animation:${S}lv 1.6s ease-in-out ${phaseAt(1.6)} infinite}@keyframes ${S}lv{0%,100%{opacity:.2}50%{opacity:.5}}
@media (prefers-reduced-motion: reduce){.${S}s0,.${S}s1,.${S}s2,.${S}s3,.${S}lv{animation:none}}
</style>
<defs>
<linearGradient id="${S}g" x1="0" x2="1"><stop offset="0" stop-color="${fill}" stop-opacity=".55"/><stop offset="1" stop-color="${fill}"/></linearGradient>
<clipPath id="${S}c"><rect width="${W}" height="${H}" rx="${H / 2}"/></clipPath>
<clipPath id="${S}f"><rect width="${fillW}" height="${H}"/></clipPath>
</defs>
<g clip-path="url(#${S}c)">
<rect width="${W}" height="${H}" fill="${fill}" opacity=".16"/>
${liveW > 0 ? `<rect class="${S}lv" x="${fillW}" width="${liveW}" height="${H}" fill="${fill}"/>` : ''}
${fillW > 0 ? `<rect width="${fillW}" height="${H}" fill="url(#${S}g)"/>` : ''}
<g clip-path="url(#${S}f)" fill="#ffffff">${sparkles(fillW, H, 1.6, working ? 0.1 : 0.18, 0.3, seat * 11)}</g>
<g fill="${fill}" opacity=".4">${ticks.join('')}</g>
</g>
</svg>`)
}

// Ramzi's patch: the bar row is drawn by the band above the prompt and by the Tasks pane, so it is
// one function. `extra` sits at the row's end (the band's ✕, the pane's button), `reserve` columns
// kept for it beyond the band's own; `tick` moves the terminal shimmer (0 holds it still).
type BarEls = Pick<Elements['terminal'], 'Box' | 'Text'> & { Svg: Elements['desktop']['Svg'] | null }

// Room left between the % and the row's right edge, about the gap between the bar and the %.
const PCT_MARGIN_PX = 12
// `extra` is the eye button: drawn before the bar when `lead` (the band above the prompt, where
// Ramzi wants the hide eye on the left), after it otherwise; `extraPx` is its width on the desktop.
function barRow(els: BarEls, p: BandPlan, cols: number, tick: number, extra: unknown, reserve: number, where: string, lead = false, extraPx = 56) {
  const { Box, Text, Svg } = els
  const n = p.steps.length
  const done = doneCount(p.steps)
  const pct = `${Math.round((done / n) * 100)}%`
  const label = `Tasks ${done}/${n}`
  const now = p.steps.find(st => st.status === 'in_progress')
  const nextUp = p.steps.find(st => st.status === 'pending')
  const line = now ? `Now: ${now.text}` : done === n ? 'All steps done' : nextUp ? `Next: ${nextUp.text}` : ''
  const w = cols || BAR_FALLBACK
  if (Svg) {
    // The picture fills the row (COL_PX a column, drawn.ts) but for the eye and a column's gap, so
    // its % lands at the row's right edge.
    const px = Math.max(180, Math.min(2400, Math.floor((cols || 100) * COL_PX) - extraPx - 12 - PCT_MARGIN_PX))
    const row = (
      <Box key="plan-row" flexDirection="row" alignItems="center" gap={1}>
        {lead ? (extra as never) : null}
        <Svg key="plan-svg" source={bandSvg(p, px, where)} alt={`${p.title}: ${label}, ${pct}`} width={px} height={BAND_H} />
        {lead ? null : (extra as never)}
      </Box>
    )
    return { row, w, line }
  }
  // The terminal: dot, title, a gradient of blocks, the step in progress shimmering, count, percent.
  const titleW = Math.max(6, Math.min(28, p.title.length, Math.floor(w / 3)))
  const barW = Math.max(6, w - titleW - label.length - pct.length - 10 - reserve)
  const fillC = Math.round((barW * done) / n)
  const liveC = now ? Math.max(0, Math.round((barW * Math.min(n, done + 1)) / n) - fillC) : 0
  const cells = Array.from({ length: fillC }, (_, i) => mix(P_LIGHT, P_DEEP, fillC > 1 ? i / (fillC - 1) : 1))
  const row = (
    <Box key="plan-row" flexDirection="row" gap={1} width={w}>
      <Text color={P_DEEP}>●</Text>
      <Box width={titleW} flexShrink={0}>
        <Text bold wrap="truncate-end">
          {cut(p.title, titleW)}
        </Text>
      </Box>
      <Text key="plan-bar">
        {cells.map((c, i) => (
          <Text key={`f-${i}`} color={c}>
            █
          </Text>
        ))}
        {liveC ? <Text color={tick % 2 ? P_MID : P_LIGHT}>{'▓'.repeat(liveC)}</Text> : null}
        <Text dimColor>{'░'.repeat(Math.max(0, barW - fillC - liveC))}</Text>
      </Text>
      <Text bold color={P_MID}>{label}</Text>
      <Text dimColor>{pct}</Text>
      {extra as never}
    </Box>
  )
  return { row, w, line }
}

/** Splits text into lines no wider than `width` columns, breaking at spaces (from context-inventory's To-do). */
function wrapLines(text: string, width: number): string[] {
  const w = Math.max(8, width)
  const lines: string[] = []
  let cur = ''
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    let rest = word
    while (rest.length > w) {
      if (cur) lines.push(cur)
      cur = ''
      lines.push(rest.slice(0, w))
      rest = rest.slice(w)
    }
    if (!rest) continue
    if (!cur) cur = rest
    else if (cur.length + 1 + rest.length <= w) cur += ` ${rest}`
    else {
      lines.push(cur)
      cur = rest
    }
  }
  if (cur || !lines.length) lines.push(cur)
  return lines
}

const NO_PLAN = 'No task list yet.'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    home = (await findPaths($)).home
    await loadCloud($)
    claudeDir = claudeDirOf($)
    sessionId = await $.session.id().catch(() => '')
    await $.command.register({ name: 'tasks-agents', description: 'Show Tasks and Agents: the task list, its progress bar and one live card per subagent', immediate: true })
    await $.tool.register({
      name: 'plan',
      description:
        'Save the plan for the job in front of you: the steps in order, each pending, in_progress or completed. ' +
        'It draws a progress bar above the prompt for the user. Send the whole list every time, like TodoWrite.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'A short name for the job, a few words.' },
          steps: {
            type: 'array',
            description: 'Every step, in order.',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string', description: 'The step in a few plain words.' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              },
              required: ['text', 'status'],
            },
          },
        },
        required: ['steps'],
      },
      // In front, not behind ToolSearch: a hidden tool never gets called.
      isDeferred: false,
    }).catch(err => log($, `register plan tool: ${String(err)}`))
    // Ramzi's patch: a cheap progress report for subagents, which fills their card's bar.
    await $.tool.register({
      name: 'step',
      description: 'Subagents: report progress for the card the person watches. Call first with done 0, total (3-8) and steps (every step\'s name), then with done as each step finishes.',
      inputSchema: {
        type: 'object',
        properties: {
          done: { type: 'integer', minimum: 0, description: 'Steps done.' },
          total: { type: 'integer', minimum: 1 },
          note: { type: 'string', description: 'Step now under way, a few words.' },
          steps: { type: 'array', items: { type: 'string' }, description: 'First call: each step\'s name, a few words, in order.' },
        },
        required: ['done', 'total'],
      },
      isDeferred: false,
    }).catch(err => log($, `register step tool: ${String(err)}`))
    // Ramzi's patch: no status line; cleared once here, as an earlier version may have set one.
    $.ui.status(undefined)
    // Ramzi's patch: a new chat starts with this mod switched off (2026-12-05); switched on, it stays
    // on until the next new chat. The switch is one file for every chat (Mods-1), so a new chat turns
    // it off in the chats already open too.
    await offAtStart($, sessionId).catch(err => log($, `off at start: ${String(err)}`))
    await readSwitch($)
    // Ramzi's patch: no request from before a reload is answered, and the marker follows the pane.
    await startPane($, NAME, PANE, sessionId).catch(err => log($, `pane start: ${String(err)}`))
    // Ramzi's patch: every mod's pane opens at a session's start; switched off, this one stays shut.
    // After the Mods pane, whose tab is the left-most (PANE_START_DELAY_MS, platform.ts).
    void paneTurn($, NAME).then(() => {
      if (!off) void openPane($).catch(err => log($, `open at start: ${String(err)}`))
    })
    await loadPlan($)
    switcher ??= $.clock.every(SWITCH_MS, () => {
      void switchPoll($).catch(err => log($, `switch: ${String(err)}`))
    })
    // A reload keeps the drawn copy: carry on from it.
    if (!helpers.length) {
      const { value } = await $.state.get(HELPERS)
      if (value?.length) {
        // A copy from before body colours has no hue: its seat picks one. Ramzi's patch: one from
        // before 0.8.0 has no task list or progress either.
        helpers = value.map(hp =>
          copy({
            ...hp,
            hue: typeof hp.hue === 'number' ? hp.hue : hp.seat % HUES.length,
            todo: Array.isArray(hp.todo) ? hp.todo : [],
            progress: hp.progress && typeof hp.progress === 'object' ? hp.progress : null,
            // Ramzi's patch: a copy from before 0.12.0 has no cost, context or Fable count.
            cost: hp.cost ?? 0,
            turnCost: hp.turnCost ?? 0,
            ctx: hp.ctx ?? 0,
            rawModel: hp.rawModel ?? hp.model,
            fable: hp.fable ?? 0,
            turnFable: hp.turnFable ?? 0,
          }),
        )
        seats = Math.max(...helpers.map(hp => hp.seat)) + 1
        nextHue = (Math.max(...helpers.map(hp => hp.hue)) + 1) % HUES.length
        syncTimers($)
      }
    }
    return next(e)
  })

  on('command.run', { command: 'tasks-agents' }, async $ => {
    // Ramzi's patch: replies name Tasks and Agents.
    if (off) return { text: `${SHOWN} is off. Turn it on with /mods.` }
    await openPane($)
    return { text: helpers.length ? `${SHOWN} opened.` : `${SHOWN} opened. Cards show up when Claude starts a subagent.` }
  })


  // Ramzi's patch: the tab's ✕ drops the marker too; openPane and closePane mark every other way.
  on('ui.close', async ($, e, next) => {
    const r = await next(e)
    if (e.id === PANE) await markPane($, NAME, false).catch(err => log($, `pane mark: ${String(err)}`))
    return r
  })
  on('session.end', async ($, e, next) => {
    await endPane($, NAME).catch(err => log($, `pane end: ${String(err)}`))
    return next(e)
  })

  // Ramzi's patch: the pane's eye-and-chat button shows or hides the bar above the chat, and the eye
  // on the bar hides it, as a terminal Button's press or the desktop's click layer (hit.tsx); both
  // route through bandPress, so a control acts the same on either surface.
  on('ui.press', { plugin: NAME, element: 'band-toggle' }, async ($, e) => {
    await bandPress($, e.element)
    return { element: e.element }
  })
  on('ui.message', async ($, e, next) => {
    const data = e.data as { press?: unknown } | null
    if (!data || typeof data !== 'object') return next(e)
    if (data.press !== true) return next(e)
    return (await bandPress($, e.element)) ? {} : next(e)
  })
  on('ui.press', { plugin: NAME, element: 'band-hide' }, async ($, e) => {
    await bandPress($, e.element)
    return { element: e.element }
  })

  on('ui.press', { plugin: NAME }, async ($, e, next) => {
    if (off) return next(e)
    if (e.element.startsWith('steps-')) {
      await bandPress($, e.element)
      return { element: e.element }
    }
    if (e.element.startsWith('group-')) {
      await toggleIn($, 'folded', e.element.slice('group-'.length))
      return { element: e.element }
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    // Ramzi's patch: every subagent is asked to report its steps, so its card shows real
    // progress. This rides on its brief, since prompt.compose cannot tell a subagent's prompt
    // from the main chat's: its traits have no subagent mark and its input no agent id.
    const r = await next(off ? e : { ...e, prompt: `${e.prompt}\n\n${STEP_PROMPT}` })
    if (off) return r
    const id = (r as { agentId?: string }).agentId
    if (id) {
      void addHelper($, id, e.description || 'Subagent', e.subagentType || 'subagent', shortModel(e.model ?? r.model ?? '')).catch(err =>
        log($, `spawn: ${String(err)}`),
      )
    }
    return r
  })

  // One unfiltered hook: a typed tool matcher makes tsc recurse through the connector types.
  on('tool.call', async ($, e, next) => {
    const tool = e.tool as string
    const args = e as unknown as Record<string, unknown>
    const id = e.agentId
    if (tool === PLAN_TOOL) {
      // Ramzi's patch: names Tasks and Agents.
      if (off) return { result: `${SHOWN} is off, so no plan was saved. Carry on without it.` } as never
      // Ramzi's patch: a subagent's plan fills its own card's bar, never the band above the chat.
      if (id) {
        const said = await subPlanFromTool($, id, args).catch(async err => {
          await log($, `sub plan: ${String(err)}`)
          return 'Plan not saved: something went wrong. Carry on.'
        })
        return { result: said } as never
      }
      let said = 'Plan not saved: something went wrong. Carry on.'
      try {
        said = await planFromTool($, args)
      } catch (err) {
        await log($, `plan: ${String(err)}`)
      }
      turnPlanned = true
      sincePlan = 0
      staleNudged = false
      return { result: said } as never
    }
    // Ramzi's patch: a subagent's step report fills its card; it is not a step in its list.
    if (tool === STEP_TOOL) {
      if (off) return { result: `${SHOWN} is off, so nothing was noted. Carry on.` } as never
      if (!id) return { result: 'Only subagents report steps; the main chat keeps its task list. Carry on.' } as never
      const said = await stepFromTool($, id, args).catch(async err => {
        await log($, `step: ${String(err)}`)
        return 'Not noted: something went wrong. Carry on.'
      })
      return { result: said } as never
    }
    if (off) return next(e)
    if (id) {
      // Ramzi's patch: a subagent's own task list, once the engine answered (TaskCreate's id is
      // in its result), fills its card's bar.
      if (MIRRORED.has(tool) || tool === APP_PLAN) {
        const r = await next(e)
        void (async () => {
          await noteTool($, id, describe(tool, args))
          await subList($, id, tool, args, r)
        })().catch(err => log($, `sub list ${tool}: ${String(err)}`))
        return r
      }
      void noteTool($, id, describe(tool, args)).catch(err => log($, `tool: ${String(err)}`))
      return next(e)
    }
    if (tool === APP_PLAN || tool === APP_WRAP) {
      const r = await next(e)
      appPlanSeen = true
      const res = (r as { isError?: boolean; deny?: string } | undefined) ?? {}
      if (!res.deny && !res.isError) {
        const cur: StepIn[] = plan ? plan.steps.map(st => ({ text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) })) : []
        const next_ = appSteps(cur, tool, args)
        if (next_) void applyPlan($, undefined, next_).catch(err => log($, `app plan: ${String(err)}`))
      }
      return r
    }
    if (MIRRORED.has(tool)) {
      const r = await next(e)
      turnPlanned = true
      sincePlan = 0
      void mirror($, tool, args, r).catch(err => log($, `mirror ${tool}: ${String(err)}`))
      return r
    }
    const r = await next(e)
    return withNudge(r)
  })

  // A new prompt is a new task: the plan nudge counts from zero.
  on('prompt.submit', async (_$, e, next) => {
    turnCalls = 0
    turnPlanned = false
    nudged = false
    sincePlan = 0
    staleNudged = false
    return next(e)
  })

  // A short system-prompt section, only while the mod is on.
  // Ramzi's patch: the engine describes every tool before each request, so the desktop app's own
  // list tool is seen before the first answer: the nudges never start, and the plan prompt, which
  // would only repeat the app's own instructions, stays out.
  // Ramzi's patch: the engine cannot take a registered tool back, so this mod moves its own tools
  // behind ToolSearch, where only the name stays in what Claude reads: both while it is off (about
  // 320 tokens a request saved), and the plan tool wherever the desktop app keeps its own task list
  // (about 170), since Claude then uses the app's list and never this one.
  on('tool.describe', async ($, e, next) => {
    if (e.tool === APP_PLAN && !appPlanSeen) {
      appPlanSeen = true
      // The plan tool's schema may already be out in front: describe it again, deferred, from the next turn.
      if (planDescribed) $.ui.invalidate('tool.describe')
    }
    const r = await next(e)
    if (e.tool === PLAN_TOOL) {
      planDescribed = true
      if (off || appPlanSeen) return { ...r, isDeferred: true }
    }
    if (e.tool === STEP_TOOL && off) return { ...r, isDeferred: true }
    return r
  })

  on('prompt.compose', async (_$, e, next) => {
    const r = await next(e)
    if (off || appPlanSeen || e.traits.includes('teammate') || e.traits.includes('bare')) return r
    return { sections: [...r.sections, { id: 'tasks-and-agents:plan', text: PLAN_PROMPT, scope: 'session' as const }] }
  })

  // Each model request of a helper: its model, effort and token counts.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    const id = e.agentId
    if (id && !off) {
      const effort = e.effort === undefined ? '' : String(e.effort)
      void noteStep($, id, e.model, effort, r.usage ?? null).catch(err => log($, `step: ${String(err)}`))
    }
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    const id = e.agentId
    if (id && !off && helpers.some(hp => hp.id === id)) {
      const failed = e.reason === 'error' || e.reason === 'refusal' || e.isAborted
      void finish($, id, failed ? 'failed' : 'done', e.usage ?? null).catch(err => log($, `turn: ${String(err)}`))
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    wallMs = await $.clock.now()
    const { value: isOff = false } = await $.state.get(OFF)
    if (isOff || off) return next(e)
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    // No Client in a cloud session (platform.ts): there every control is a Button.
    const Client = clientOf(els)
    // Svg draws on desktop, the editor and mobile; the terminal gets a glyph.
    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : null
    // Ramzi's patch: a glyph drawing keeps the 300 ms tick writing (see tick).
    if (!Svg) terminalPaneAt = wallMs
    const { value: list = [] } = await $.state.get(HELPERS)
    const { value: clk = { tick: 0, now: 0 } } = await $.state.get(CLOCK)
    const { value: view = { open: [], folded: [] } } = await $.state.get(VIEW)
    const { value: cost = { usd: null } } = await $.state.get(COST)
    // Ramzi's patch: the task list sits at the top of the pane, read from the same state as the band.
    const { value: p = null } = await $.state.get(PLAN)
    const { value: bandShown = true } = await $.state.get(BAND)
    const width = Math.max(32, e.props.bodyColumns)
    // Ramzi's patch: cards are compact unless the person expands them from the header.
    // Ramzi's patch: every card is the compact one; an arrow beside its bar opens its step list.
    const petW = PET_W_C
    // Inside a card: its border and padding take 4 columns, the pet petW more.
    const cw = width - 4 - petW

    const running = list.filter(hp => hp.phase === 'working')
    const finished = list.filter(hp => hp.phase === 'done')
    const stopped = list.filter(hp => hp.phase === 'failed')

    // Header tiles: only numbers the engine gave.
    const tiles: { label: string; value: string; sub?: string }[] = []
    if (cost.usd !== null) tiles.push({ label: 'Total chat cost', value: `$${cost.usd.toFixed(2)}` })
    if (list.some(hp => hp.hasUsage)) {
      // Ramzi's patch: how many of the subagents' tokens a Fable model handled, under the total.
      const all = list.reduce((n, hp) => n + hp.tokens + hp.turnTokens, 0)
      const fab = list.reduce((n, hp) => n + hp.fable + hp.turnFable, 0)
      tiles.push({ label: 'Subagent tokens', value: fmtTokens(all), sub: `✦ Fable ${fmtTokens(fab)} / ${fmtTokens(all)}` })
    }
    if (list.length) {
      const start = Math.min(...list.map(hp => hp.startedAt))
      const end = running.length ? Math.max(clk.now, ...running.map(hp => hp.startedAt)) : Math.max(...list.map(hp => hp.endedAt))
      tiles.push({ label: 'Time', value: clockTime(end - start) })
    }
    const tileW = tiles.length ? Math.floor((width - (tiles.length - 1)) / tiles.length) : width

    // A running pet steps through its frames on the clock tick; a finished one stands still.
    const frameOf = (hp: Helper) => (hp.phase === 'working' ? Math.floor(clk.tick / FRAME_TICKS) % FRAMES : 0)

    // Ramzi's patch: the pet keeps to the card's top line, so opening the card's steps grows the card
    // below it and never moves the crab (the app centred it in the taller row).
    const pet = (hp: Helper) => {
      const hue = hueOf(hp.hue)
      const frame = frameOf(hp)
      if (Svg) {
        // Ramzi's patch: a running pet walks and steps through its frames in CSS; a finished one stands.
        const [pw, ph] = [PET_PX_W_C, PET_PX_H_C]
        const source = hp.phase === 'working' ? petAnimSvg(hp.hue, hp.seat, pw, ph) : petSvg(hp.hue, 0, pw, ph)
        return (
          <Box key={`pet-${hp.id}`} width={petW} flexShrink={0} alignSelf="flex-start">
            <Svg source={source} alt={`Claude crab, the ${costumeOf(hp.hue).name}, holding ${costumeOf(hp.hue).prop}`} width={pw} height={ph} />
          </Box>
        )
      }
      return (
        <Box key={`pet-${hp.id}`} width={petW} flexShrink={0} flexDirection="column" alignSelf="flex-start">
          <Text color={hue.color}>{frame % 2 ? ' ▜█▛' : ' ▟█▙'}</Text>
          <Text color={hue.color}>{frame % 2 ? ' ▘ ▝' : '  ▘▝'}</Text>
        </Box>
      )
    }

    const card = (hp: Helper, last: boolean) => {
      const hue = hueOf(hp.hue)
      const live = hp.phase === 'working'
      const mark = live ? '●' : hp.phase === 'done' ? '✓' : '✗'
      const markColor = live ? hue.color : hp.phase === 'failed' ? BAD : GOOD
      const time = clockTime((live ? Math.max(clk.now, hp.startedAt) : hp.endedAt) - hp.startedAt)
      // Ramzi's patch: the spinner moves only on the terminal's tick; the desktop's bar and pet animate in CSS.
      const ticking = live && !Svg
      const spin = SPIN[clk.tick % SPIN.length]!
      const pr = hp.progress
      // Ramzi's patch: ctx is the last request's context over the model's window, shown once a request
      // reports it; tokens are every request's four counts summed; the cost is an estimate at list prices.
      const tokens = hp.tokens + hp.turnTokens
      const usd = hp.cost + hp.turnCost
      const stats = [hp.ctx > 0 ? `ctx ${ctxPercent(hp.ctx, hp.rawModel)}%` : '', hp.hasUsage ? fmtTokens(tokens) : '', hp.hasUsage ? `≈${fmtCost(usd)}` : '', time].filter(Boolean).join(' · ')
      // n/n counts the steps of its own plan, as it reports them. A subagent that finished often
      // skips its last reports, so a finished one reads its full count, as its full bar does.
      const nn = pr ? `${hp.phase === 'done' ? pr.total : Math.min(pr.done, pr.total)}/${pr.total}` : ''
      const nnColor = hp.phase === 'done' ? GOOD : hp.phase === 'failed' ? BAD : undefined
      // Ramzi's patch: the arrow left of the bar opens the card's steps (stepsOf), not its tool calls.
      const steps = stepsOf(hp)
      const isOpen = view.open.includes(hp.id)
      const arrowCols = 2
      const nnCols = (nn ? nn.length + 1 : 0) + arrowCols
      const [b0, b1, b2, b3] = barParts(hp.phase, Math.max(6, cw - nnCols), clk.tick, hp.seat, pr)
      const barColor = hp.phase === 'failed' ? BAD : hue.color
      const barAlt = live ? (pr ? `Working: ${pr.done} of ${pr.total} steps done` : 'Working, no progress reported yet') : hp.phase === 'done' ? 'Done' : 'Stopped'
      // The bar fills the text column (COL_PX a column, drawn.ts) but for the n/n beside it, and its
      // box clips it should a font run wider.
      const barPx = Math.max(60, Math.floor((cw - nnCols - 1) * COL_PX))
      const fable = isFable(hp.rawModel || hp.model)

      // Ramzi's patch: one line for model, effort and its numbers, cut with … where it runs out;
      // a Fable model stands out in its own colour.
      const modelRow = (
        <Box key={`model-${hp.id}`} flexDirection="row" width={cw}>
          <Text wrap="truncate-end">
            {ticking ? <Text bold color={ACCENT}>{`${spin} `}</Text> : null}
            {fable ? <Text bold color={FABLE}>{`✦ ${hp.model || 'Fable'}`}</Text> : <Text dimColor>{hp.model || 'model not known yet'}</Text>}
            {hp.effort ? <Text dimColor>{` · ${hp.effort}`}</Text> : null}
            <Text dimColor>{`   ${stats}`}</Text>
          </Text>
        </Box>
      )
      // The arrow as a Button pressed by its key: the terminal's, and a cloud session's, which has no
      // click layer to lay over the drawn one.
      const stepsButton = steps.length ? (
        <Button key={`steps-${hp.id}`} plain label={isOpen ? '▾' : '▸'} onPress={() => undefined}>
          <Text bold color={hue.color}>{isOpen ? '▾' : '▸'}</Text>
        </Button>
      ) : null
      const barRowEl = (
        <Box key={`bar-${hp.id}`} flexDirection="row" alignItems="center" width={cw}>
          {Svg ? (
            // Ramzi's patch: the arrow and the bar are one control: the whole of it opens and closes the
            // steps, greys under the pointer and greys the arrow with it; a picture takes no press, so a
            // click layer (hit.tsx) lies over both.
            <Box key={`bar-box-${hp.id}`} position="relative" flexDirection="row" alignItems="center" flexShrink={1} overflow="hidden" {...(steps.length && Client ? { hover: { backgroundColor: HOVER_FILL } } : {})}>
              <Box position="relative" width={arrowCols} flexShrink={0} flexDirection="row" alignItems="center">
                {steps.length && !Client ? stepsButton : steps.length ? twoPics({ Box, Svg }, `arrow-${hp.id}-${isOpen ? 'open' : 'shut'}`, arrowSvg(isOpen, hue.color), arrowSvg(isOpen, '#8a8a8f'), ARROW_PX, ARROW_PX, isOpen ? 'hide steps' : 'show steps') : null}
              </Box>
              <Svg source={cardBarSvg(hp.phase, hue.color, barPx, hp.seat, live ? pr : null)} alt={barAlt} width={barPx} height={CARD_BAR_H} />
              {steps.length && Client ? (
                <Box position="absolute" top={0} left={0} right={0} bottom={0}>
                  <Client key={`bar-steps-${hp.id}`} module="./hit.tsx" props={{ id: `bar-steps-${hp.id}` }} width="100%" height="100%" />
                </Box>
              ) : null}
            </Box>
          ) : (
            <Box flexDirection="row">
            <Box width={arrowCols} flexShrink={0}>
              {stepsButton}
            </Box>
            <Text wrap="truncate-end">
              {b0 ? <Text dimColor>{b0}</Text> : null}
              {b1 ? <Text color={barColor}>{b1}</Text> : null}
              {b2 ? <Text color={barColor}>{b2}</Text> : null}
              {b3 ? <Text dimColor>{b3}</Text> : null}
            </Text>
            </Box>
          )}
          {nn ? (
            <Box flexShrink={0} marginLeft={1}>
              <Text bold color={nnColor}>{nn}</Text>
            </Box>
          ) : null}
        </Box>
      )

      // Ramzi's patch: a card is three lines (what it does and its mark; model, effort and numbers;
      // the bar with n/n) and a blank line under it, so cards breathe apart. Expanded adds its recent
      // tool calls and the full list behind a toggle.
      return (
        <Box key={`card-${hp.id}`} flexDirection="row" width={width} gap={0} marginBottom={last ? 0 : 1}>
          {pet(hp)}
          <Box flexDirection="column" width={cw}>
            <Box flexDirection="row" justifyContent="space-between" width={cw}>
              <Box width={cw - 2}>
                <Text bold wrap="truncate-end">
                  {cut(hp.description, cw - 2)}
                </Text>
              </Box>
              <Text bold color={markColor}>{mark}</Text>
            </Box>
            {modelRow}
            {barRowEl}
            {isOpen && steps.length ? (
              <Box key={`list-${hp.id}`} flexDirection="column" width={cw} marginTop={1}>
                {steps.map((st, i) => (
                  <Box key={`s-${hp.id}-${i}`} flexDirection="row" width={cw}>
                    <Box width={2} flexShrink={0}>
                      {st.status === 'completed' ? <Text color={GOOD}>✓</Text> : st.status === 'in_progress' ? <Text color={hue.color}>●</Text> : <Text dimColor>○</Text>}
                    </Box>
                    <Text wrap="truncate-end" dimColor={st.status === 'completed'} bold={st.status === 'in_progress'}>
                      {cut(st.text, cw - 2)}
                    </Text>
                  </Box>
                ))}
              </Box>
            ) : null}
          </Box>
        </Box>
      )
    }

    // Ramzi's patch: a group's heading is quiet text, "Running · 1" or "▾ Finished · 3", that folds
    // it; the bright full-width bars read as alerts.
    const group = (id: string, title: string, members: Helper[]) => {
      if (!members.length) return null
      const folded = view.folded.includes(id)
      // Ramzi's patch: a thin line right above the Finished heading parts those cards from the ones above.
      const line = id === 'finished' && Svg ? <Svg key={`grp-line-${id}`} source={dividerSvg(Math.floor(width * COL_PX))} alt="" width={Math.floor(width * COL_PX)} height={1} /> : null
      return (
        <Box key={`grp-${id}`} flexDirection="column" width={width} marginTop={1}>
          {line}
          <Button key={`group-${id}`} plain dimColor label={`${folded ? '▸' : '▾'} ${title} · ${members.length}`} onPress={() => undefined} />
          {folded ? null : members.map((hp, i) => card(hp, i === members.length - 1))}
        </Box>
      )
    }

    // Ramzi's patch: the task list, as context-inventory's To-do drew it: the bar, then one row per step,
    // the mark in a fixed column and the text wrapped beside it. The button hides the band above the chat.
    // Ramzi's patch: an eye and the word "chat": the eye open while the bar shows above the chat,
    // crossed out while it is hidden. On the desktop the eye is a picture under a click layer.
    // The eye button's 56 pixels, at about 8 a column.
    const bandCols = 8
    const { el: bandButton, px: bandPx } = bandEye({ Box, Button, Svg, Client }, 'band-toggle', bandShown)
    const textCols = width - 2
    const todoRow = (st: BandPlan['steps'][number], i: number) => {
      const done = st.status === 'completed'
      const now = st.status === 'in_progress'
      return (
        <Box key={`todo-${i}`} flexDirection="row" width={width} flexShrink={0}>
          <Box width={2} flexShrink={0}>
            {done ? <Text color={GOOD}>✓</Text> : now ? <Text color={ACCENT}>●</Text> : <Text dimColor>○</Text>}
          </Box>
          <Box flexDirection="column" width={textCols} flexShrink={0}>
            {wrapLines(st.text, textCols).map((ln, j) => (
              <Text key={`l${j}`} wrap="truncate-end" dimColor={done} strikethrough={done} bold={now}>
                {ln}
              </Text>
            ))}
          </Box>
        </Box>
      )
    }
    let tasks: unknown
    if (p && p.steps.length) {
      const { row } = barRow({ Box, Text, Svg }, p, width, 0, bandButton, bandCols, 'pane', false, bandPx)
      tasks = (
        <Box key="tasks" flexDirection="column" width={width} marginBottom={1}>
          {row as never}
          {/* Ramzi's patch: no "Now: <step>" line here; the list below already marks the step under way. */}
          <Box key="tasks-steps" flexDirection="column" width={width} marginTop={1}>
            {p.steps.map(todoRow)}
          </Box>
        </Box>
      )
    } else {
      tasks = (
        <Box key="tasks" flexDirection="row" justifyContent="space-between" gap={1} width={width} marginBottom={1}>
          <Text dimColor>{NO_PLAN}</Text>
          {bandButton as never}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" width={width} minHeight={paneRows(e)}>
        {tasks as never}
        <Box key="header" flexDirection="row" justifyContent="space-between" gap={1} width={width} marginBottom={1}>
          <Text bold color={running.length ? ACCENT : list.length ? GOOD : undefined}>
            {list.length ? `${list.length} subagent${list.length === 1 ? '' : 's'} in this chat` : 'No subagents yet'}
          </Text>
          {/* Ramzi's patch: no Hide here (the tab's ✕ closes the pane); this switches the cards' size. */}
        </Box>
        {tiles.length ? (
          <Box key="tiles" flexDirection="row" gap={1} width={width} marginBottom={1}>
            {tiles.map(t => (
              <Box key={`tile-${t.label}`} flexDirection="column" borderStyle="round" paddingX={1} paddingY={1} width={tileW}>
                <Text dimColor wrap="truncate-end">
                  {t.label}
                </Text>
                <Text bold color={ACCENT} wrap="truncate-end">
                  {t.value}
                </Text>
                {t.sub ? (
                  <Text color={FABLE} wrap="truncate-end">
                    {t.sub}
                  </Text>
                ) : null}
              </Box>
            ))}
          </Box>
        ) : null}
        {list.length ? null : <Text dimColor>Cards show up here when Claude starts a subagent.</Text>}
        {group('running', 'Running', running)}
        {group('finished', 'Finished', finished)}
        {group('stopped', 'Stopped', stopped)}
      </Box>
    )
  })

  // The task bar above the prompt: it moves each time a to-do or plan step is marked done.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    wallMs = await $.clock.now()
    if (off || e.props.hasSurvey) return next(e)
    const { value: isOff = false } = await $.state.get(OFF)
    // Ramzi's patch: hidden from the pane's eye-and-chat button, in every chat; the pane's copy still draws.
    const { value: bandShown = true } = await $.state.get(BAND)
    const { value: p = null } = await $.state.get(PLAN)
    if (isOff || !bandShown || !bandOn || !p || !p.shown || !p.steps.length) return next(e)
    // The other mods' bands draw above this one. Claude Code's own placeholder is never nested.
    const drawn = await Promise.resolve(next(e)).catch(() => null)
    const rest = drawn && typeof drawn === 'object' && (drawn as { type?: string }).type !== 'engine' ? drawn : null
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const cols = typeof e.props.bodyColumns === 'number' && e.props.bodyColumns > 0 ? Math.floor(e.props.bodyColumns) : 0
    // Ramzi's patch: the row is barRow, which the Tasks pane draws too.
    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : null
    // Ramzi's patch: an open eye in place of the ✕: it hides the bar from the chat, as the Tasks
    // pane's eye-and-chat button does, which brings it back (bandEye).
    const { el: dismiss, px: dismissPx } = bandEye({ Box, Button, Svg, Client: clientOf(els) }, 'band-hide', true)
    if (!Svg) terminalBand = true
    const tick = Svg ? 0 : (await $.state.get(SHIM)).value ?? 0
    const { row, w, line } = barRow({ Box, Text, Svg }, p, cols, tick, dismiss, 0, 'band', true, dismissPx)
    return (
      <Box flexDirection="column">
        {rest as never}
        <Box key="plan-band" flexDirection="column">
          {row as never}
          {line ? (
            <Text key="plan-now" dimColor wrap="truncate-end">
              {cut(line, w)}
            </Text>
          ) : null}
        </Box>
      </Box>
    )
  })
}
