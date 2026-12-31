<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.1.0] -->

<div align="center">

<img src="assets/banner.png" alt="MEOW/ACC — Autonomous AI Coding Agent for VS Code" width="100%" />

<br />

<h1>MEOW/ACC for VS Code</h1>

<p>
  <strong>Autonomous coding agent powered by the <code>HEAV3NS-MICRO</code> Rust engine.</strong><br />
  Open Access &middot; 0% BYOK markup &middot; Live streaming diffs &middot; REWIND checkpoints &middot; Native MCP &amp; cloud sync.
</p>

<p>
  <a href="https://meowacc.com"><img src="https://img.shields.io/badge/MEOW%2FACC-Open_Access-ff2d8d?style=for-the-badge" alt="MEOW/ACC Open Access" /></a>
  <a href="https://meowacc.com/code"><img src="https://img.shields.io/badge/Companion-Native_Mac-2849bc?style=for-the-badge" alt="MEOWACC Native Mac" /></a>
  <a href="https://code.visualstudio.com"><img src="https://img.shields.io/badge/VS_Code-1.95%2B-0b1021?style=for-the-badge&logo=visualstudiocode" alt="VS Code 1.95+" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-111827?style=for-the-badge" alt="Apache-2.0 License" /></a>
</p>

</div>

---

## Why MEOW/ACC

**MEOW/ACC (`MA-002`)** pairs the **LUMI** sidebar inside VS Code with the compiled **`HEAV3NS-MICRO` Rust agent runtime**—giving you fast local execution, transparent step-by-step approvals, and zero subscription paywalls or token markups.

| Pillar | What You Get |
| :--- | :--- |
| **Native Rust Runtime** | `HEAV3NS-MICRO` runs locally over typed stdio JSON-RPC with 40+ slash commands, REWIND checkpoints, worktrees, and crash-safe WAL/CAS storage. |
| **Zero-Markup Providers** | Bring your own API key or OAuth subscription—**xAI Grok (OAuth)**, **OpenAI Codex**, **Claude Code**, **OpenRouter**, and **Cloudflare Workers AI**. |
| **Streaming Diff Playback** | Line-buffered live edits with intra-line LCS highlights, hunk folding, and direct `file:line` editor navigation. |
| **11-Tab Sovereign Studio** | Inspect Walkthroughs, Execution Telemetry, MEOW-JOY architecture checks, Automation, REWIND history, Memory, Swarm, Project, Git, and Side Query. |
| **5 Execution Postures** | Switch cleanly between `Plan`, `Ask`, `Accept Edits`, `Auto Review`, and `Full Access`—all unlocked in Open Access. |
| **Adaptive Voice Input** | 3-tier speech-to-text with Web Audio RMS metering, automatic OS mic fallback, silence guard, and Groq / OpenAI / Gemini / local Whisper transcription. |

---

## Supported Providers

Connect in seconds—no MEOW/ACC credit intermediary or markup:

| Provider | Auth Method | Highlights |
| :--- | :--- | :--- |
| **xAI Grok (OAuth)** | SuperGrok / Grok CLI OAuth | Browser PKCE, RFC 8628 Device Code, or `~/.grok/auth.json` import — Grok 4.7, Grok 4.6, Grok 4.5, Grok Build, and 2M-context Grok 4.20 over `/v1/responses`. |
| **OpenAI Codex** | ChatGPT OAuth | Sign in with your ChatGPT Plus, Pro, or Team subscription with automatic account model discovery. |
| **Claude Code** | Local Subscription CLI | Direct bundled SDK transport using your local Claude subscription. |
| **OpenRouter** | API Key (BYOK) | Access frontier Claude, GPT, Gemini, DeepSeek, Qwen, and open-weight models through one key. |
| **Cloudflare Workers AI** | Account Token | Run edge-hosted models directly on your Cloudflare account. |

---

## 30-Second Setup

1. **Install** **MEOW/ACC** from the Extensions view (`meowacc.meowacc-vs`) and open the **MEOWACC** icon in the Activity Bar.
2. **Connect a Provider** in **Settings → Models** (sign in with Grok OAuth, ChatGPT Codex, Claude Code, or paste an OpenRouter / Cloudflare token).
3. **Optional Cloud Sync**: Sign in with a free [meowacc.com](https://meowacc.com) account to sync zero-PII personal usage insights, MCP `/mcp` tools, and workspaces across VS Code and macOS.

---

## Two Doors, One Engine

| Surface | Catalog | Best For | Access | Link |
| :--- | :---: | :--- | :---: | :--- |
| **MEOW/ACC for VS Code** | `MA-002` | VS Code & CLI developers | **Open Access** | [Connect Hub](https://meowacc.com/connect) |
| **MEOWACC Native Mac** | `MA-001` | Native Swift/AppKit macOS 14+ cockpit | **Open Access** | [Explore Native Mac](https://meowacc.com/code) |
| **MEOW/ACC Cloud** | `WEB` | Live AI Tokenomics, CreditWatch & Personal Insights | **Open Access** | [meowacc.com](https://meowacc.com) |

---

## Architecture & Developer Docs

MEOWACC-VS is built on a **5-zone Joyzoning TypeScript Extension Host** (`PLUMBING` → `DOMAIN` → `INFRASTRUCTURE` → `CORE` → `UI`) with typed ProtoBus (`13` services) and HostBridge (`3` services) RPCs.

- **Documentation Portal**: [`docs/README.md`](docs/README.md) · [`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md)
- **Architecture & Governance**: [`docs/CONSTITUTION.md`](docs/CONSTITUTION.md) · [`docs/PROJECT_MAP.md`](docs/PROJECT_MAP.md) · [`docs/knowledgebase/README.md`](docs/knowledgebase/README.md)
- **History & Releases**: [`docs/history/COMPLETE-GIT-CHRONICLE.md`](docs/history/COMPLETE-GIT-CHRONICLE.md) · [`CHANGELOG.md`](CHANGELOG.md) · [`ROADMAP.md`](ROADMAP.md)
- **Community & Security**: [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`SECURITY.md`](SECURITY.md) · [`SUPPORT.md`](SUPPORT.md) · [`LICENSE`](LICENSE)
