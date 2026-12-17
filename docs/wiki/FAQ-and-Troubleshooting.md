<!-- [LAYER: UI] -->
# FAQ and Troubleshooting

**Q: `architectureInvariants.test.ts` fails with a `"vscode"` import error in `src/core/`.**
Route the VS Code API call through `HostBridge` (`proto/host/*.proto`) or an `I<ClassName>` interface in `src/domain/interfaces/index.ts`. See [PB-004](../playbooks/PB-004-joyzoning-audit-and-module-decomposition.md).

**Q: `Host Mic` reports `silent: true` or cannot find a recorder.**
Ensure OS microphone permissions are granted to VS Code / your terminal and at least one of `ffmpeg`, `rec`, `pw-record`, `parecord`, `arecord`, or `sox` is installed on `PATH`. See [PB-005](../playbooks/PB-005-voice-capture-silence-guards-and-stt-failover.md).

**Q: `npm run docs:roll:check` reports drift.**
Run `npm run docs:roll` after editing any file in `docs/roadmap/` or `docs/changelog/`.

**Q: Protobuf types are out of sync between Extension Host and `webview-ui`.**
Run `npm run protos && npm run protos:webview` and then `npm run build:all`. See [PB-003](../playbooks/PB-003-protobuf-schema-drift-and-codegen-recovery.md).
