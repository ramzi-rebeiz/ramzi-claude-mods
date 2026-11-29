import { expect, test } from 'claude-code/testing'

import { graphSvg, verdictOf } from '../hooks/branches'
import { repoLabel, touchesGit } from '../hooks/shared'

test('verdicts follow the counts against origin and the upstream', () => {
  expect(verdictOf({ ahead: 3, behind: 0, unpushed: 0, remoteAhead: 0 }, false)).toBe('ff')
  expect(verdictOf({ ahead: 3, behind: 2, unpushed: 0, remoteAhead: 0 }, false)).toBe('behind')
  expect(verdictOf({ ahead: 0, behind: 5, unpushed: null, remoteAhead: 0 }, false)).toBe('merged')
  expect(verdictOf({ ahead: 4, behind: 0, unpushed: 1, remoteAhead: 1 }, false)).toBe('diverged')
  expect(verdictOf({ ahead: 0, behind: 0, unpushed: 0, remoteAhead: 0 }, true)).toBe('default')
})

test('the graph names every branch and colours its verdict', () => {
  const svg = graphSvg(
    {
      root: '/home/r/docker-containers',
      label: 'docker-containers',
      defaultRef: 'origin/master',
      fetchedAt: null,
      branches: [
        { name: 'master', upstream: 'origin/master', isCurrent: false, ahead: 0, behind: 0, unpushed: 0, remoteAhead: 0, verdict: 'default' },
        { name: 'dc-ramzi-34', upstream: 'origin/dc-ramzi-34', isCurrent: true, ahead: 2, behind: 0, unpushed: 0, remoteAhead: 0, verdict: 'ff' },
        { name: 'dc-ramzi-33', upstream: 'origin/dc-ramzi-33', isCurrent: false, ahead: 1, behind: 4, unpushed: 0, remoteAhead: 0, verdict: 'behind' },
      ],
    },
    480,
  )
  expect(svg.startsWith('<svg')).toBe(true)
  expect(svg).toMatch(/dc-ramzi-34/)
  expect(svg).toMatch(/#3fb950/)
  expect(svg).toMatch(/#d29922/)
  expect(svg).not.toMatch(/<script/)
})

test('helpers spot git commands and label repos', () => {
  expect(touchesGit('git add x && git commit -m "a b"')).toBe(true)
  expect(touchesGit('gh pr merge 12')).toBe(true)
  expect(touchesGit('ls -la')).toBe(false)
  expect(repoLabel('/home/r/console/c4/src')).toBe('c4/src')
  expect(repoLabel('/home/r/worktrees/dc-ramzi-34')).toBe('worktrees/dc-ramzi-34')
  expect(repoLabel('/home/r/docker-containers')).toBe('docker-containers')
})
