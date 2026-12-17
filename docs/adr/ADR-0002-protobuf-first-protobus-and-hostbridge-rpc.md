<!-- [LAYER: UI] -->
# ADR-0002: Protobuf-First Dual-Bus RPC (`ProtoBus` and `HostBridge`)

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Architecture
- **Related work**: Commits `4505a6c`, `478d73c`, `6a1fd6a`; [KB-02](../knowledgebase/02-protobus-and-hostbridge-rpc.md)

## Status

Accepted.

## Context

The LUMI React webview and Extension Host communicate over `postMessage`, while `CORE` needs host window/editor/workspace capabilities without importing `"vscode"`. Ad-hoc JSON message strings drift silently between host and webview.

## Decision

Define all Extension Host ↔ Webview contracts in `proto/dietcode/*.proto` (`13` services, `181` RPCs) and all Extension Host ↔ VS Code API contracts in `proto/host/*.proto` (`3` services, `17` RPCs), generating typed TypeScript clients and service registries via `scripts/build-proto.mjs`, `scripts/generate-protobus.mjs`, and `scripts/generate-hostbridge.mjs`.

### Options considered

- **Untyped `postMessage` switch statements**: Rejected due to schema drift and lack of compile-time type safety.

## Consequences

### Positive

- End-to-end typed unary and streaming RPCs across host and webview.

### Negative / trade-offs

- Requires running `npm run protos && npm run protos:webview` whenever `.proto` files change.

## Verification

- [`src/core/rpc/__tests__/rpc-handler.test.ts`](../../src/core/rpc/__tests__/rpc-handler.test.ts)
- [`src/infrastructure/hosts/vscode/hostbridge/__tests__/hostbridge.test.ts`](../../src/infrastructure/hosts/vscode/hostbridge/__tests__/hostbridge.test.ts)
- [`src/__tests__/roundtrip.test.ts`](../../src/__tests__/roundtrip.test.ts)
