/** One call a connector made in this chat. */
export type CallRow = {
  /** Humanised tool name: "search threads". */
  tool: string
  /** The main argument, short: a query, an id, a file name. */
  summary: string
  /** Milliseconds since the epoch; 0 when unknown. */
  at: number
  /** True for a CLI call made through Bash. */
  cli: boolean
}

/** One connector, with every call it made. */
export type ConnectorRow = {
  /** Logo key and press address: "gmail", "fireflies". */
  key: string
  name: string
  count: number
  /** Order of last use: higher is newer. */
  seq: number
  /** Used through a CLI in Bash. */
  cli: boolean
  /** Used through an MCP tool. */
  mcp: boolean
  /** Newest last; capped. */
  calls: CallRow[]
}

/** One skill, with how many times this chat used it. */
export type SkillRow = {
  name: string
  count: number
  seq: number
  /** Loaded at start through a memory file (CLAUDE.md import). */
  always: boolean
}

/** One file in the chat's context. */
export type FileRow = {
  /** Absolute path. */
  path: string
  /** True for a memory file the chat loaded at start (CLAUDE.md, AGENTS.md, MEMORY.md). */
  auto: boolean
  seq: number
}

export type Inventory = {
  connectors: ConnectorRow[]
  files: FileRow[]
  skills: SkillRow[]
}

declare module 'claude-code' {
  interface PluginState {
    'context-inventory': {
      inv: Inventory
      /** Key of the connector whose call list is open; '' for none. */
      open: string
      /** True when switches.json turns the mod off. */
      off: boolean
      /** Sections the person closed with the header arrow: connectors, files, skills. Ramzi's patch: no To-do any more. */
      folded: string[]
      /** First context file row shown in the 10-row window. */
      fileTop: number
    }
  }
}
