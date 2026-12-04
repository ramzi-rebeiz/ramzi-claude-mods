// Runs the Git mod's own data path (hooks/git.ts, graph.ts, prs.ts) against the real repos under home
// and the real `gh`, reading only, and prints what each tab would draw. With --html <file>, it also
// writes the Graph tab's rows as a page to look at in headless Chrome.
//
//   npx -y tsx plugins/git/scripts/real-data.mts [repo-name] [--all] [--html out.html]
import { execFile } from 'node:child_process'
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { aheadBehind, copyOfPath, fetchMyPrs, fetchRepoPrs, findRepos, type Io, readPatch, splitPatch } from '../hooks/git'
import { headlineText, laneLabel, readGraph } from '../hooks/graph'
import { rowGlyphs, rowSvg, sliceWidth } from '../hooks/picture'
import { agesText, aheadText, behindText, ciMark, DEFAULT_SORT, REVIEW_LABEL, tableRows } from '../hooks/prs'
import { prSessions } from '../hooks/sessions'
import type { PrRow } from '../types'

const io: Io = {
  run: (argv, cwd, timeoutMs = 30_000) =>
    new Promise(resolve =>
      execFile(argv[0]!, argv.slice(1), { cwd, timeout: timeoutMs, maxBuffer: 8 << 20 }, (err, stdout, stderr) =>
        resolve({ exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) }),
      ),
    ),
  list: async dir => readdirSync(dir, { withFileTypes: true }).map(d => ({ name: d.name, kind: d.isDirectory() ? 'dir' : d.isFile() ? 'file' : 'other' })),
  mtime: async p => {
    try {
      return statSync(p).mtimeMs
    } catch {
      return 0
    }
  },
}

const args = process.argv.slice(2)
const htmlAt = args.includes('--html') ? args[args.indexOf('--html') + 1] : ''
const want = args.find(a => !a.startsWith('--') && a !== htmlAt) ?? 'docker-containers'
const home = homedir()

const t0 = Date.now()
const repos = await findRepos(io, home)
console.log(`repos under ${home} (${Date.now() - t0} ms):`)
for (const r of repos) console.log(`  ${r.name.padEnd(36)} ${r.slug.padEnd(40)} ${r.copies.length} copies, newest ${r.copies[0]?.path} [${r.copies[0]?.branch}]`)
const repo = repos.find(r => r.name === want)
if (!repo) throw new Error(`no repo ${want}`)
const copy = repo.copies.find(c => c.path === repo.root) ?? repo.copies[0]!
console.log(`\ncopyOfPath(${copy.path}/README.md) =`, copyOfPath(repos, `${copy.path}/README.md`)?.copy.path)

const repoPrs = await fetchRepoPrs(io, copy.path, repo.slug)
console.log(`\n${repo.slug}: ${repoPrs.length} PRs on GitHub (any state)`)
const graph = await readGraph(io, { repo: repo.name, slug: repo.slug, copy: copy.path, branch: copy.branch, prs: repoPrs, showAll: args.includes('--all'), showDone: args.includes('--done') })
console.log(`\nGraph of ${graph.copy} [${graph.branch}]: ${headlineText(graph)}; ${graph.others} others' branches hidden`)
for (const l of graph.lanes) console.log(`  lane ${String(l.col).padStart(2)} ${l.name.padEnd(28)} ${l.kind.padEnd(5)} ${laneLabel(l, graph.base)} ahead ${l.ahead}${l.older ? ` (+${l.older} older)` : ''} ${l.pr ? `#${l.pr.number} ${l.pr.state.toLowerCase()}` : ''} ${l.done ? 'DONE' : ''}${l.shown ? '' : ' (folded)'}`)
for (const r of graph.rows) console.log(`  ${rowGlyphs(graph.cols, r.segs).padEnd(graph.cols * 2)} ${r.hash.slice(0, 8)} ${r.tips.map(t => `[${t.label}]`).join('')} ${r.subject.slice(0, 60)}`)

const mine = await fetchMyPrs(io, home)
if (typeof mine === 'string') throw new Error(mine)
// The session that opened each PR, as the pane names it (sessions.ts).
const sessions = await prSessions(io, `${home}/.claude/projects`, mine.map(p => ({ url: p.url, head: p.head })))
const rows: PrRow[] = []
for (const pr of mine) {
  const local = repos.find(r => r.slug === pr.slug)
  const ab = local ? await aheadBehind(io, local.copies[0]!.path, `origin/${pr.base}`, `origin/${pr.head}`) : null
  rows.push({ ...pr, ahead: ab?.ahead ?? (local ? null : pr.commits), behind: ab?.behind ?? null, cloned: Boolean(local), session: sessions.get(pr.url) ?? '' })
}
const now = Date.now()
console.log(`\nMy open PRs: ${rows.length}`)
// Each PR as the tab's two-line card, in the words the pane draws.
for (const r of tableRows(rows, { query: '', filters: { repo: '', review: '', ci: '' }, sort: DEFAULT_SORT, now })) {
  console.log(`  [${REVIEW_LABEL[r.review]}] ${r.title}  #${r.number}`)
  console.log(`      ${[r.session, `${r.repo} › ${r.head}`, ciMark(r.ci), behindText(r), aheadText(r), agesText(r, now)].filter(Boolean).join('  ')}\n`)
}
console.log(`\nfiltered "review:requested": ${tableRows(rows, { query: 'review:requested', filters: { repo: '', review: '', ci: '' }, sort: DEFAULT_SORT, now }).map(r => `#${r.number}`).join(' ')}`)

const top = graph.rows.find(r => r.files.length)
if (top) {
  const { files, cut } = splitPatch(await readPatch(io, copy.path, top.hash))
  console.log(`\ndiff of ${top.hash.slice(0, 8)}: ${files.map(f => `${f.path} +${f.add} -${f.del}`).join(', ')}${cut ? ' (cut)' : ''}; the log said ${top.files.map(f => `${f.path} +${f.add} -${f.del}`).join(', ')}`)
}

if (htmlAt) {
  const w = sliceWidth(graph.cols)
  const body = graph.rows
    .map(r => {
      const chips = r.tips.map(t => `<span class="chip" style="border-color:${graph.lanes[t.lane]?.color}">${t.label}</span>`).join('')
      return `<div class="row${r.dim ? ' dim' : ''}">${rowSvg(graph.cols, r.segs)}<span class="sub">${r.subject.replace(/</g, '&lt;')}</span>${chips}</div>`
    })
    .join('\n')
  const legend = graph.lanes
    .filter(l => l.shown)
    .map(l => `<div class="row${l.done ? ' dim' : ''}"><svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="${l.color}"/></svg><b style="color:${l.color};margin:0 8px">${l.name}</b><span class="sub">${laneLabel(l, graph.base)} · ${l.ahead} ahead</span>${l.pr ? `<span class="chip">#${l.pr.number} ${l.pr.state.toLowerCase()}</span>` : ''}</div>`)
    .join('\n')
  const head = `<h3>${headlineText(graph)}</h3><div class="sub">${graph.branch} in ${graph.repo}</div>${legend}<hr>`
  writeFileSync(htmlAt, `<!doctype html><meta charset="utf-8"><style>h3{margin:4px 0}hr{border:0;border-top:1px solid #444}body{font:13px -apple-system,'Segoe UI',sans-serif;background:#1e1e1e;color:#ddd;margin:8px}.row{display:flex;align-items:center;height:24px;white-space:nowrap}.row svg{flex:none;width:${w}px}.sub{margin:0 8px;overflow:hidden;text-overflow:ellipsis;max-width:520px}.dim{opacity:.6}.chip{border:1px solid;border-radius:6px;padding:0 6px;margin-left:4px;font-size:11px}</style>\n${head}${body}`)
  console.log(`\nwrote ${htmlAt}`)
}
