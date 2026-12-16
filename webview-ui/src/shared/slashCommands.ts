/** [LAYER: UI] */
export interface SlashCommand {
	name: string
	description?: string
	section?: "default" | "custom" | "mcp"
	cliCompatible?: boolean
}

export const BASE_SLASH_COMMANDS: SlashCommand[] = [
	{
		name: "newtask",
		description: "Create a new task with context from the current task",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "deep-planning",
		description: "Create a comprehensive implementation plan before coding",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "replan",
		description: "Return to planning and revise the approach before continuing",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "smol",
		description: "Condenses your current context window",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "newrule",
		description: "Create a new DietCode rule based on your conversation",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "reportbug",
		description: "Create a Github issue with DietCode",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "roadmap",
		description: "Auto-rolling roadmap operator console (cockpit, doctor, validate, explain-gate, …)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "document",
		description: "Triggers the forensic documentation phase to align Knowledge Ledger",
		section: "default",
		cliCompatible: true,
	},
	// HEAV3NS-MICRO Sovereign Runtime Slash Commands
	{
		name: "help",
		description: "List all available HEAV3NS-MICRO runtime slash commands",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "mode",
		description: "Inspect or switch 5-stop execution posture (ask|accept-edits|plan|auto-review|full-access|next)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "posture",
		description: "Alias for /mode — inspect or step the 5-stop execution posture",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "preview-request",
		description: "Zero-side-effect outbound wire manifest, KV-cache prefix & byte accounting",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "receipts",
		description: "Inspect prose-free CAS turn audit receipts (heav3ns.receipt/v1)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "turn",
		description: "Inspect latest turn receipt & KV-pin or undo last turn (/turn undo)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "undo",
		description: "Path-scoped CAS turn rollback with post-turn edit conflict protection",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "restore",
		description: "Restore full workspace tree from a CAS snapshot ID",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "context",
		description: "Visual token budget HUD, KV-cache prefix stability, and tool routing",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "prompt",
		description: "Inspect active system prompt (prefix|compact|specialist|json)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "stats",
		description: "Session, arena slab, cache hit-rate, journal, and token statistics",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "vfs",
		description: "Show staged Virtual File System mutations",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "diff",
		description: "Render unified LCS diff of staged VFS, CAS turn, or session changes",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "commit",
		description: "Atomically commit staged VFS mutations to workspace disk",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "discard",
		description: "Discard all staged VFS changes",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "tools",
		description: "List core, unlocked (8-LRU), and deferred built-in tools (31 total)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "memory",
		description: "List or search persistent LUMI-MEMORY/1 vault facts",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "skills",
		description: "Inspect SKILL.md manifests and Skill Tree DAG topology",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "soul",
		description: "Inspect active Soul persona and competency telemetry",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "forge",
		description: "Synthesize a new custom skill into the Skill Tree DAG",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "doctor",
		description: "Audit Computer Use SLA health, CAS status, and Skill DAG integrity",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "computer",
		description: "Capture, observe, interpret, consult, or inspect Set-of-Marks Virtual Display",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "spatial",
		description: "Audit spatial grounding health or ground a UI target selector",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "browser",
		description: "Navigate or snapshot interactive Set-of-Marks DOM tree",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "vision",
		description: "Decode binary image metadata or generate synthetic test SVG",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "legion",
		description: "Classify a task into The Legion 7-specialist swarm DAG",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "swarm",
		description: "Alias for /legion — classify a task into a multi-agent swarm DAG",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "compact",
		description: "Force rolling LUMI-CONTEXT/1 context compaction",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "provider",
		description: "Inspect or switch across 65+ sovereign providers & wire dialects",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "providers",
		description: "List available sovereign providers & wire dialects",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "profile",
		description: "Inspect or switch Agent Profile & Joyzoning CI policy",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "model",
		description: "Inspect or switch active model (or same-provider auto routing)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "models",
		description: "Browse newest catalog models and pricing for active provider",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "reasoning",
		description: "Inspect or set reasoning effort (low|medium|high|xhigh|off)",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "snapshot",
		description: "Capture holistic session + VFS + CAS disk snapshot",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "snapshots",
		description: "List captured snapshots and CAS checkpoints",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "rewind",
		description: "Rewind session + workspace disk to snapshot or drop last N messages",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "clear",
		description: "Clear conversation messages and reset arena slab to offset 0",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "health",
		description: "Runtime health, workspace revision, posture, profile, and queue diagnostics",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "ci",
		description: "Run MEOW-JOY architectural CI gate and governance checks",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "joy",
		description: "Run native MEOW-JOY architectural check, trust, heal, or doctor command",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "sweep",
		description: "Run workspace hygiene sweep and CAS reconciliation",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "hygiene",
		description: "Inspect or run workspace hygiene audit/sweep",
		section: "default",
		cliCompatible: true,
	},
]

// VS Code-only slash commands
export const VSCODE_ONLY_COMMANDS: SlashCommand[] = [
	{
		name: "explain-changes",
		description: "Explain code changes between git refs (PRs, commits, branches, etc.)",
		section: "default",
	},
]
