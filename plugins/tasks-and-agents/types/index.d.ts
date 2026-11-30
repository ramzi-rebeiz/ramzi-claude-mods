export type HelperPhase = 'working' | 'done' | 'failed'

export type StepKind = 'Command' | 'Connector' | 'File read' | 'File write' | 'Skill' | 'Web' | 'Subagent' | 'Tool'

export type Step = {
  kind: StepKind
  /** Short label for the step list: "Gmail · search threads", "pre-outline.md". */
  label: string
  /** Dim text after the label: a file's folder. Empty when there is none. */
  dim: string
  /** The same step in plain words for the live line: "Reading pre-outline.md". */
  live: string
}

export type Helper = {
  /** The id `agent.spawn` answered; tool calls and turns of its loop carry it. */
  id: string
  description: string
  /** The agent type: general-purpose, Explore, a plugin's agent. */
  type: string
  /** Display model ("Opus 5.5"), empty when not known yet. */
  model: string
  /** Effort the engine asked for on its last step, empty when not known. */
  effort: string
  phase: HelperPhase
  /** Clock time it started and, once over, when it ended. */
  startedAt: number
  endedAt: number
  /** How many tool calls it made in all. */
  count: number
  /** Its last 200 steps, oldest first; the last one is the live step. */
  steps: Step[]
  /** Tokens from finished turns, plus the live turn's steps so far. */
  tokens: number
  turnTokens: number
  /** True once the engine reported any usage for it. */
  hasUsage: boolean
  /** Ramzi's patch: estimated USD from list prices (hooks/usage.ts), finished turns plus the live turn's steps. */
  cost: number
  turnCost: number
  /** Ramzi's patch: the last request's context size in tokens, for its ctx %. */
  ctx: number
  /** Ramzi's patch: the model id the engine reports ("claude-fable-5-1"), for prices and the window. */
  rawModel: string
  /** Ramzi's patch: how many of its tokens a Fable model handled, finished turns plus the live turn. */
  fable: number
  turnFable: number
  /** Position in the desk, in start order. */
  seat: number
  /** Which costume its pet wears (12; the card takes its colour); running helpers never share one while there are 12 or fewer. */
  hue: number
  /** Ramzi's patch: its own task list (TodoWrite, the Task tools, update_plan, the plan tool); empty when it keeps none. */
  todo: { text: string; status: PlanStatus; id?: string }[]
  /** Ramzi's patch: the step names its step reports gave (index n: the step under way after n done), for a subagent with no list of its own. */
  reported?: string[]
  /** Ramzi's patch: how far it is, from its task list or its step reports; null until it says. */
  progress: HelperProgress | null
}

/** Ramzi's patch: what a subagent's card bar fills to; `live` while a step is under way. */
export type HelperProgress = { done: number; total: number; live: boolean; note: string }

export type PlanStatus = 'pending' | 'in_progress' | 'completed'

/** What the plan band draws: the chat's plan, and whether the band shows it now. */
export type BandPlan = {
  title: string
  steps: { text: string; status: PlanStatus }[]
  /** False once a finished plan has held at 100% for 20 s, or for an empty list. */
  shown: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'tasks-and-agents': {
      helpers: Helper[]
      /** Tick count (the terminal's spinner and pet frames) and the clock time of the last write, for elapsed times. */
      clock: { tick: number; now: number }
      /** Which cards show their full step list, which groups are folded, and whether cards are drawn full size (compact when unset). */
      view: { open: string[]; folded: string[]; expanded?: boolean }
      /** The chat's /cost total in US dollars, null where the host keeps none. */
      cost: { usd: number | null }
      /** True while switches.json turns the mod off. */
      off: boolean
      /** True while switches.json hides the band and the pane ("tasks-and-agents:hidden"). */
      hidden: boolean
      /** The plan the band draws; null before the first plan. */
      plan: BandPlan | null
      /** Shimmer tick for the step in progress; it counts only while one is in progress. */
      shimmer: number
      /** Ramzi's patch: false while "tasks-and-agents:band": false in switches.json hides the bar above the prompt. */
      band: boolean
    }
  }
}
