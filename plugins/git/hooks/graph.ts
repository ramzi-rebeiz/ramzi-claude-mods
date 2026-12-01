// The Graph tab's picture as data: one lane per branch, each in its own colour and column from where it
// left main, the rows of commits in an order where a child is always above its parents, and per row
// the segments its slice of the picture draws (picture.ts draws them, pane.tsx lays them out). Merged
// branches read as done: dimmed, and folded away unless shown.
import type { AheadBehind, GraphRow, GraphView, Kind, LaneView, Pr, Seg, Tip } from '../types'
import { aheadBehind, type Commit, defaultBranch, type Io, kindOf, prFor, readLog, readRefs, type Ref } from './git'

// Main's own commits shown: its newest, then every commit a branch left it from.
export const MAIN_SHOW = 8
// A lane's newest commits shown; older ones fold into its count.
export const LANE_SHOW = 15
// Commits off main read in one go.
const EXCLUSIVE_MAX = 400

export const MAIN_COLOR = '#4a90d9'
export const LANE_COLORS = ['#e5534b', '#57ab5a', '#c69026', '#b083f0', '#39c5cf', '#e0823d', '#d16d9e', '#8ddb8c']

export type GraphInput = {
  repo: string
  slug: string
  copy: string
  branch: string
  base: string
  baseRef: string
  baseHash: string
  headHash: string
  headline: AheadBehind | null
  refs: Ref[]
  mainList: Commit[]
  exclusive: Commit[]
  extra: Commit[]
  prs: readonly Pr[]
  showAll: boolean
  showDone: boolean
}

// Which branches the graph draws: main, Ramzi's own and the view branches, the checked-out one,
// and every other with the switch on.
export function visibleRefs(refs: readonly Ref[], base: string, branch: string, showAll: boolean): { shown: Ref[]; others: number } {
  const shown: Ref[] = []
  let others = 0
  for (const r of refs) {
    if (r.name === base) continue
    const kind = kindOf(r.name, base)
    if (showAll || kind !== 'other' || r.name === branch) shown.push(r)
    else others += 1
  }
  return { shown, others }
}

// Children before parents, the newest first among those free to go.
export function topoOrder(commits: readonly Commit[]): Commit[] {
  const kept = new Map(commits.map(c => [c.hash, c]))
  const waiting = new Map<string, number>()
  for (const c of commits) for (const p of c.parents) if (kept.has(p)) waiting.set(p, (waiting.get(p) ?? 0) + 1)
  const ready = commits.filter(c => !waiting.get(c.hash))
  const out: Commit[] = []
  while (ready.length) {
    let at = 0
    for (let i = 1; i < ready.length; i++) if ((ready[i]?.time ?? 0) > (ready[at]?.time ?? 0)) at = i
    const c = ready.splice(at, 1)[0]!
    out.push(c)
    for (const p of c.parents) {
      const n = (waiting.get(p) ?? 0) - 1
      if (!kept.has(p)) continue
      waiting.set(p, n)
      if (n === 0) ready.push(kept.get(p)!)
    }
  }
  return out
}

type Building = LaneView & { tips: string[]; commits: string[]; fork: string; local: string; remote: string }

export function buildGraph(input: GraphInput): GraphView {
  const all = new Map<string, Commit>()
  for (const c of [...input.mainList, ...input.extra, ...input.exclusive]) if (!all.has(c.hash)) all.set(c.hash, c)
  const offMain = new Set(input.exclusive.map(c => c.hash))
  const { shown, others } = visibleRefs(input.refs, input.base, input.branch, input.showAll)

  // Each branch's commits off main, reached from its tips without crossing into main.
  const reachOf = (tips: string[]) => {
    const seen = new Set<string>()
    const stack = tips.filter(t => offMain.has(t))
    while (stack.length) {
      const h = stack.pop()!
      if (seen.has(h)) continue
      seen.add(h)
      for (const p of all.get(h)?.parents ?? []) if (offMain.has(p)) stack.push(p)
    }
    return seen
  }
  const order: Record<Kind, number> = { main: 0, mine: 1, other: 1, view: 2 }
  const candidates = shown
    .map(r => ({ ref: r, kind: kindOf(r.name, input.base), reach: reachOf([r.local, r.remote].filter(Boolean)) }))
    .sort((a, b) => order[a.kind] - order[b.kind] || a.reach.size - b.reach.size || a.ref.name.localeCompare(b.ref.name))

  // A stacked branch reaches every commit of the one under it, so the smaller lane claims first and
  // the one on top stops at its tip: "on <branch>".
  const owner = new Map<string, number>()
  const lanes: Building[] = [
    { name: input.base, kind: 'main', color: MAIN_COLOR, col: 0, from: '', pr: null, done: false, ahead: 0, older: 0, shown: true, tips: [], commits: [], fork: '', local: '', remote: input.baseHash },
  ]
  const exclusiveOrder = input.exclusive.map(c => c.hash)
  for (const cand of candidates) {
    const idx = lanes.length
    const commits = exclusiveOrder.filter(h => cand.reach.has(h) && !owner.has(h))
    for (const h of commits) owner.set(h, idx)
    const pr = input.slug ? prFor(input.prs, input.slug, cand.ref.name) : undefined
    const tip = cand.ref.local || cand.ref.remote
    // Its base: walk the tip's first parents past its own commits.
    let from = 'main'
    let fork = ''
    for (let h: string | undefined = tip; h; h = all.get(h as string)?.parents[0]) {
      const at = owner.get(h)
      if (at === idx) continue
      if (at !== undefined) from = lanes[at]?.name ?? 'main'
      fork = h
      break
    }
    const ahead = cand.reach.size
    const isHead = cand.ref.name === input.branch
    const done = !isHead && (pr ? pr.state !== 'OPEN' : ahead === 0 && cand.kind !== 'view')
    lanes.push({
      name: cand.ref.name,
      kind: cand.kind,
      color: '',
      col: 0,
      from,
      pr: pr ? { number: pr.number, state: pr.state, url: pr.url, review: pr.review, title: pr.title } : null,
      done,
      ahead,
      older: 0,
      shown: !done || input.showDone,
      tips: [cand.ref.local, cand.ref.remote].filter(Boolean),
      commits,
      fork,
      local: cand.ref.local,
      remote: cand.ref.remote,
    })
  }

  // What is drawn: main's newest, each shown lane's newest, and the commits shown lanes left main from.
  const kept = new Set<string>()
  const mainKept = input.mainList.slice(0, MAIN_SHOW).map(c => c.hash)
  for (const h of mainKept) kept.add(h)
  for (const lane of lanes.slice(1)) {
    if (!lane.shown) continue
    const keep = lane.commits.slice(0, LANE_SHOW)
    lane.older = lane.commits.length - keep.length
    for (const h of keep) kept.add(h)
    if (lane.fork && all.has(lane.fork)) kept.add(lane.fork)
    // A branch with nothing of its own off main shows where it points.
    if (!lane.commits.length) for (const t of lane.tips) if (all.has(t)) kept.add(t)
  }
  const rows = topoOrder([...kept].map(h => all.get(h)!).filter(Boolean))
  const rowOf = new Map(rows.map((c, i) => [c.hash, i]))
  const laneOf = (h: string) => owner.get(h) ?? 0

  // Columns: main first, then each shown lane in the order its first row comes.
  let next = 1
  const firstRow = (l: Building) => Math.min(...l.commits.map(h => rowOf.get(h) ?? Infinity))
  for (const lane of lanes.slice(1).filter(l => l.shown && l.commits.length).sort((a, b) => firstRow(a) - firstRow(b))) lane.col = next++
  const cols = Math.max(1, next)
  // Colours go by column, so no two lanes drawn side by side share one; the rest follow on.
  let spare = next - 1
  for (const lane of lanes.slice(1)) lane.color = LANE_COLORS[((lane.col || ++spare) - 1) % LANE_COLORS.length]!

  const segs: Seg[][] = rows.map(() => [])
  const dimOf = (lane: Building) => lane.done
  const mainRows = rows.map((c, i) => (laneOf(c.hash) === 0 ? i : -1)).filter(i => i >= 0)
  const edge = (r: number, p: number, travel: number, a: number, b: number, color: string, dash: boolean, dim: boolean) => {
    const extra = { ...(dash ? { dash: true as const } : {}), ...(dim ? { dim: true as const } : {}) }
    segs[r]!.push(travel === a ? { t: 'v', c: a, from: 1, to: 2, color, ...extra } : { t: 'cu', a, b: travel, upper: false, color, ...extra })
    for (let k = r + 1; k < p; k++) segs[k]!.push({ t: 'v', c: travel, from: 0, to: 2, color, ...extra })
    segs[p]!.push(travel === b ? { t: 'v', c: b, from: 0, to: 1, color, ...extra } : { t: 'cu', a: travel, b, upper: true, color, ...extra })
  }
  rows.forEach((c, r) => {
    const lane = lanes[laneOf(c.hash)]!
    c.parents.forEach((p, i) => {
      let target = rowOf.get(p)
      let dash = false
      if (target === undefined && i === 0) {
        // A parent not drawn: main's chain goes on to its next drawn commit, a lane's to where it left.
        if (laneOf(c.hash) === 0) target = mainRows.find(m => m > r)
        else target = lane.fork ? rowOf.get(lane.fork) : undefined
        dash = true
        if (target !== undefined && target <= r) target = undefined
      }
      if (target === undefined) {
        segs[r]!.push({ t: 'v', c: lane.col, from: 1, to: 2, color: lane.color, dash: true, ...(dimOf(lane) ? { dim: true as const } : {}) })
        return
      }
      const pLane = lanes[laneOf(rows[target]!.hash)]!
      const travel = i === 0 ? lane.col : pLane.col
      const color = i === 0 ? lane.color : pLane.color
      edge(r, target, travel, lane.col, pLane.col, color, dash, dimOf(i === 0 ? lane : pLane))
    })
  })

  const outRows: GraphRow[] = rows.map((c, r) => {
    const li = laneOf(c.hash)
    const lane = lanes[li]!
    const head = c.hash === input.headHash
    const tips: Tip[] = []
    lanes.forEach((l, k) => {
      if (k > 0 && !l.shown) return
      const name = k === 0 ? input.base : l.name
      if (l.local && l.local === c.hash) tips.push({ label: name, lane: k, origin: false, head: name === input.branch })
      if (l.remote && l.remote === c.hash && l.remote !== l.local) tips.push({ label: `origin/${name}`, lane: k, origin: true, head: false })
    })
    return {
      hash: c.hash,
      lane: li,
      segs: [...segs[r]!, { t: 'n', c: lane.col, color: lane.color, ...(c.parents.length > 1 ? { merge: true as const } : {}), ...(head ? { head: true as const } : {}), ...(lane.done ? { dim: true as const } : {}) }],
      tips,
      subject: c.subject,
      body: c.body,
      author: c.author,
      coAuthors: c.coAuthors,
      time: c.time,
      files: c.files,
      dim: lane.done,
    }
  })
  // The local default branch, when it has moved off origin's, marks its row too.
  const localBase = input.refs.find(r => r.name === input.base)?.local
  if (localBase && localBase !== input.baseHash) {
    const row = outRows.find(r => r.hash === localBase)
    row?.tips.push({ label: input.base, lane: 0, origin: false, head: input.branch === input.base })
  }

  return {
    repo: input.repo,
    slug: input.slug,
    copy: input.copy,
    branch: input.branch,
    base: input.base,
    baseRef: input.baseRef,
    headline: input.headline,
    cols,
    lanes: lanes.map(({ name, kind, color, col, from, pr, done, ahead, older, shown }) => ({ name, kind, color, col, from, pr, done, ahead, older, shown })),
    rows: outRows,
    others,
  }
}

// Reads one working copy's graph: the default branch, every ref, main's newest commits, every commit
// the shown branches hold off main, and the headline for the checked-out branch.
export async function readGraph(
  io: Io,
  o: { repo: string; slug: string; copy: string; branch: string; prs: readonly Pr[]; showAll: boolean; showDone: boolean },
): Promise<GraphView> {
  const { base, ref } = await defaultBranch(io, o.copy)
  const refs = await readRefs(io, o.copy)
  const baseRefObj = refs.find(r => r.name === base)
  const baseHash = (ref.startsWith('origin/') ? baseRefObj?.remote : baseRefObj?.local) ?? ''
  const headHash = (await io.run(['git', 'rev-parse', 'HEAD'], o.copy, 10_000).catch(() => ({ stdout: '' }))).stdout.trim()
  const { shown } = visibleRefs(refs, base, o.branch, o.showAll)
  const tips = [...new Set(shown.flatMap(r => [r.local, r.remote]).filter(Boolean))]
  const exclusive = tips.length ? await readLog(io, o.copy, ['--topo-order', '-n', String(EXCLUSIVE_MAX), ...tips, '--not', ref]) : []
  const mainList = await readLog(io, o.copy, ['--first-parent', '-n', String(MAIN_SHOW), ref])
  // Where each branch left main, read when older than main's newest.
  const off = new Set(exclusive.map(c => c.hash))
  const byHash = new Map([...exclusive, ...mainList].map(c => [c.hash, c]))
  const forks = new Set<string>()
  for (const r of shown) {
    for (let h: string | undefined = r.local || r.remote; h; h = byHash.get(h as string)?.parents[0]) {
      if (off.has(h)) continue
      forks.add(h)
      break
    }
  }
  const missing = [...forks].filter(h => !byHash.has(h))
  const extra = missing.length ? await readLog(io, o.copy, ['--no-walk=unsorted', ...missing]) : []
  const headline = o.branch === 'HEAD' ? await aheadBehind(io, o.copy, ref, 'HEAD') : await aheadBehind(io, o.copy, ref, o.branch)
  return buildGraph({ repo: o.repo, slug: o.slug, copy: o.copy, branch: o.branch, base, baseRef: ref, baseHash, headHash, headline, refs, mainList, exclusive, extra, prs: o.prs, showAll: o.showAll, showDone: o.showDone })
}

// The headline the Graph tab leads with, and how a lane reads, in the pane and in scripts/real-data.mts.
export const headlineText = (g: GraphView) => (g.headline ? `${g.headline.ahead} ahead · ${g.headline.behind} behind ${g.base}` : g.branch === 'HEAD' ? 'detached HEAD' : `no ${g.baseRef} to compare with`)
// How a lane reads: "from main" or "on <branch>", the word the default branch goes by in this repo.
export const laneLabel = (l: LaneView, base: string) => (l.kind === 'main' ? '' : l.from === 'main' || l.from === base ? `from ${base}` : `on ${l.from}`)
