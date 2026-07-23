# Changelog

All notable changes to `@cots/sample` are documented here.
This project adheres to [Semantic Versioning](https://semver.org/).

## [1.9.0] - 2026-07-23

### Changed (breaking)
- `ControlPlaneClient.generateCredentials()` now takes a required second `tag: string` parameter --
  agent-registry's `POST /agents/:id/credentials/rotate` now rejects a missing or blank `tag` (it's
  the only way a human tells keys apart on the API Keys tab, so it's no longer optional).
  `onboardAgent()` passes `'Initial key'` for you; any other direct caller must supply one.

## [1.8.1] - 2026-07-23

### Fixed
- `startHeartbeat()`'s default `onError` now logs the failure to `console.error` instead of
  silently swallowing it. A rotated/revoked credential (or any other ping failure) previously
  401'd forever with zero visible signal -- an agent's dashboard "Last seen"/status would just go
  stale with nothing in the logs to explain why. Pass your own `onError` to `startHeartbeat()` (or
  handle it via `autoPing: false` + manual `ping()` calls) to fully customize this.

## [1.8.0] - 2026-07-22

### Added
- `autoPing` — `createCotsClient()`/`createAgentClient()` now start `startHeartbeat()` themselves as
  soon as the client is constructed, so true minimal setup (`createCotsClient(configFromEnv())`)
  alone is enough to keep "Last seen" fresh — no explicit `startHeartbeat()` call needed at all.
  Default `true`. Configure via `autoPing: false` (opt out entirely — e.g. to call
  `startHeartbeat()` yourself with a custom `onSuccess`/`onError`), `autoPingIntervalMs` (default
  `60_000`), and `autoPingInfo` (the `host`/`region`/`runtime_version` sent with each automatic
  ping) on `AgentSdkConfig`. `configFromEnv()` reads `COTS_AUTO_PING` (`'false'` disables) and
  `COTS_AUTO_PING_INTERVAL_MS`.

This changes the *default* runtime behavior of `createCotsClient()`/`createAgentClient()` (a
background timer now starts automatically instead of requiring an explicit `startHeartbeat()`
call) — no API is removed or renamed, but set `autoPing: false` if you need the old
construct-then-opt-in-manually behavior.

## [1.7.0] - 2026-07-22

### Added
- `AgentClient.startHeartbeat()`/`stopHeartbeat()` — pings once immediately, then every
  `intervalMs` (default 60s), so a deployed agent doesn't need to write its own `setInterval`
  around `ping()`. Idempotent (calling `startHeartbeat()` again while running is a no-op); the
  timer is `unref()`'d so it won't by itself keep an otherwise-idle process alive.

Purely additive — no breaking changes.

## [1.6.0] - 2026-07-22

### Added
- `createCotsClient()` — same client as `createAgentClient()` (kept, unchanged), just the name
  we'd recommend going forward for a minimal-setup feel:
  `createCotsClient(configFromEnv())`.
- `resolveConfig()` (and so `createAgentClient()`/`createCotsClient()`) now validates *shape*, not
  just presence: `tenantId`/`agentId` must match `ten_.../agt_...`, `apiKey`/`apiSecret` must match
  `..._key_<hex>`/`..._secret_<hex>`, and `actionGatewayApiUrl` must parse as a URL. A malformed
  value now throws immediately at client-construction time instead of surfacing as a confusing
  401/network error on the first real call. `configFromEnv()`'s existing missing-var checks are
  unchanged.
- `ControlPlaneClient.activateCredential()`.

### Fixed
- `ControlPlaneClient.onboardAgent()` (new in this same version, not yet released) minted a
  credential but never activated it -- since agent-registry's credentials now start `inactive` by
  design, an onboarded agent's own key/secret didn't actually authenticate anywhere until someone
  separately activated it by hand. `onboardAgent()` now calls `activateCredential()` itself.
- `AgentCredentials` was missing `credential_id`, which `activateCredential()` needs.

Purely additive — no breaking changes.

## [1.5.0] - 2026-07-22

### Added
- `ControlPlaneClient.onboardAgent()` — composes the full one-time setup sequence (register tenant,
  log in, register agent, mint credentials, grant an action surface, activate) into a single call,
  so a script like a sample agent's `onboard.ts` doesn't have to hand-chain all six steps itself.
  New exported types `OnboardAgentParams`/`OnboardAgentResult`.

Purely additive — no breaking changes.

## [1.4.0] - 2026-07-22

Collapses the SDK's runtime config down to a single URL. action-gateway (Node) is now the SDK's
one configured endpoint for everything -- it forwards `/v1/intercept` to the Rust interceptor and
`/heartbeat` to agent-heartbeat internally (both still independently re-verify the agent's own
credentials, so this is a routing change, not a trust change).

### Changed (breaking)
- `AgentSdkConfig`/`ResolvedConfig` drop `dataPlaneUrl` and `agentHeartbeatUrl` -- `intercept()` and
  `ping()` now both send through `actionGatewayApiUrl` (default unchanged: `http://localhost:8083/api`).
  `configFromEnv()` no longer reads `COTS_DATA_PLANE_URL`/`COTS_AGENT_HEARTBEAT_URL`.
- A deployed agent's config is now just `tenantId`, `agentId`, `apiKey`, `apiSecret`, and
  (optionally) one URL.

## [1.3.0] - 2026-07-21

### Added
- `ping()` — a new liveness check, exported standalone and as `AgentClient.ping()`. Authenticates
  the same way as `intercept()` (this agent's own `AgentID`/`TenantID`/`APIKEY`/`SECRET`), calls
  agent-heartbeat's `POST /heartbeat`, and returns an explicit `{pong: true, agent_id, tenant_id,
  status, last_heartbeat_at}`. Each successful call also (best-effort, server-side) refreshes the
  agent's `last_seen_at` shown on the dashboard.
- `agentHeartbeatUrl` config field (`AgentSdkConfig`/`ResolvedConfig`), defaulting to
  `http://localhost:8086/api`, and a matching `COTS_AGENT_HEARTBEAT_URL` env var for
  `configFromEnv()`.
- New exported type `PingResult`.

Purely additive — no breaking changes.

## [1.2.0] - 2026-07-20

Breaking changes, folding in two rounds of fixes made locally since the last version actually
published to the registry (`1.1.0`, which predates both and never had a real interceptor contract
to authenticate against):

### Changed (breaking)
- `intercept()` now sends `AgentID`/`TenantID`/`APIKEY`/`SECRET` headers (replacing the old single
  `x-cots-api-key` header, which matched neither of the real interceptor's accepted formats).
  `apiSecret` is now a required config field alongside `apiKey`.
- `AgentSdkConfig`/`ResolvedConfig` drop `identityTenantUrl`/`agentRegistryUrl`/`humanApprovalUrl`
  — the agent's own runtime config is now just `tenantId`, `agentId`, `apiKey`, `apiSecret`,
  `dataPlaneUrl`, `actionGatewayApiUrl`.
- `AgentClient` no longer builds a `ControlPlaneClient` internally and has no `controlPlane`
  field — there's no login concept in an agent's own runtime path. `ControlPlaneClient` is now a
  fully standalone class, constructed directly (with its own 4 service URLs) by onboarding
  scripts, decoupled from `AgentClient` entirely.
- `waitForApproval()` (the exported function, not just the `AgentClient` method) drops its
  `controlPlane` parameter — it now authenticates as the agent itself (same headers as
  `intercept()`) against action-gateway's Node API, which now accepts an agent's own credential
  for this one lookup. No session/login needed anywhere in a deployed agent process.
- `registerAgent()` no longer returns a one-time `api_key` on `Agent` — credential minting is a
  separate explicit call, `generateCredentials(agentId) -> { app_key, app_secret }`.

### Added
- `NormalizedAction.prompt` (scanned server-side for prompt-injection patterns).
- `AgentCredentials`, `LoginResult` types exported from the package root.

## [1.1.0] - 2026-07-15

Last version actually published to the registry. Added API-key + session support for the
control-plane's auth model at the time.
