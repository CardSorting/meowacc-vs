# TRUST & INTEGRITY — Engagement Charter

- **Authorized Scope**: `<repository / branch / components>`
- **Out of Scope / Prohibited**: `<production databases, live destructive testing, external hosts>`
- **Commission Mode**: `full-audit | red-team | harden | deep-review | verify | supply-chain | resilience`
- **Decision Owner**: `<owner>`
- **Independent Verifier**: `<verifier-id (must differ from implementer for Level 4+)>`
- **Stopping Condition**: `<explicit evidence threshold & stop criteria>`

## Quick Execution Commands

```bash
meow-joy trust scan . --mode full-audit --save
meow-joy trust ledger .
meow-joy trust report . --audience engineering
```
