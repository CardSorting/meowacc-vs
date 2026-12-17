<!-- [LAYER: UI] -->
# PB-003: Protobuf Schema Drift and Codegen Recovery

- **Playbook ID**: PB-003
- **Related ADR / KB**: [ADR-0002](../adr/ADR-0002-protobuf-first-protobus-and-hostbridge-rpc.md), [KB-02](../knowledgebase/02-protobus-and-hostbridge-rpc.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| TypeScript errors in `src/generated/` or `webview-ui/src/shared/proto/`, or missing service methods in `serviceHandlers`. | Never hand-edit generated files in `src/generated/`, `src/shared/proto/`, or `webview-ui/src/shared/proto/`. |

## Remediation steps

1. Regenerate Extension Host stubs and registries: `npm run protos`.
2. Regenerate LUMI Webview stubs: `npm run protos:webview`.
3. Verify all 13 `dietcode.*` services are registered and match handler implementations in `src/core/controller/`.

## Verification

```bash
npm run build:all
npm test -- src/__tests__/architectureInvariants.test.ts src/__tests__/roundtrip.test.ts
```
