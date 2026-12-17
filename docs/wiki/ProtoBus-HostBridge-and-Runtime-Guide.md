<!-- [LAYER: UI] -->
# ProtoBus, HostBridge and Runtime Guide

- **Adding a ProtoBus RPC**: Edit the relevant `proto/dietcode/*.proto` schema, run `npm run protos && npm run protos:webview`, implement the handler under `src/core/controller/<service>/`, and call it from `webview-ui/src/services/grpc-client.ts`.
- **Adding a HostBridge Capability**: Edit `proto/host/*.proto`, run `npm run protos`, implement the VS Code adapter under `src/infrastructure/hosts/vscode/hostbridge/`, and invoke it from `CORE` via `getHostProvider().hostBridge`.
- **Runtime Stdio Bridge**: `Heav3nsRuntimeClient` spawns `bin/heav3ns-micro --stdio`, validates workspace binary trust via `binaryResolver.ts`, and re-syncs posture and secrets automatically if the runtime restarts.

See [KB-02](../knowledgebase/02-protobus-and-hostbridge-rpc.md) and [KB-03](../knowledgebase/03-heav3ns-micro-runtime-bridge.md).
