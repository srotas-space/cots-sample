# @cots/sample

Node.js / TypeScript SDK for the Cots.ai Agent Action Firewall & Compliance Audit Gateway. Configure
once with your organization's `tenant_id` and your agent's `agentId`, then wrap every real-world action
your agent takes in `guard()` — it calls the interceptor first and only runs your code if the action is
allowed (or gets approved by a human).

## Installation

```bash
npm install @cots/sample
```

## Quick start

```ts
import { createAgentClient } from '@cots/sample';

const agent = createAgentClient({
  tenantId: process.env.COTS_TENANT_ID!,
  agentId: process.env.COTS_AGENT_ID!,
  dataPlaneUrl: process.env.COTS_DATA_PLANE_URL,       // your deployed interceptor endpoint
  controlPlaneUrl: process.env.COTS_CONTROL_PLANE_URL, // your deployed control plane API
});

const result = await agent.guard(
  {
    targetSystem: 'Slack',
    actionType: 'send_slack_message',
    actionName: 'Post deployment notice',
    riskScore: 15,
  },
  async () => sendToSlackForReal('#ops', 'Deployment succeeded'),
);

console.log(result.decision, result.outcome);
// decision: 'allowed' | 'blocked' | 'require_approval'
// outcome:  'executed' | 'blocked' | 'timeout'
```

## Configuration

| Option | Required | Default | Description |
|---|---|---|---|
| `tenantId` | yes | — | Your organization's ID |
| `agentId` | yes | — | This agent's ID |
| `dataPlaneUrl` | no | `http://localhost:9090` | The interceptor (PEP/PDP) endpoint |
| `controlPlaneUrl` | no | `http://localhost:8080/api` | The control plane API, used for approval polling |
| `approvalTimeoutMs` | no | `30000` | How long `guard()`/`waitForApproval()` waits on a held action before giving up |
| `approvalPollMs` | no | `2000` | Poll interval while waiting on a held action's decision |

The `localhost` defaults are for local development only — set `dataPlaneUrl`/`controlPlaneUrl` to your
actual deployed endpoints everywhere else.

Or load configuration from environment variables:

```ts
import { createAgentClient, configFromEnv } from '@cots/sample';
const agent = createAgentClient(configFromEnv());
```

Reads `COTS_TENANT_ID`, `COTS_AGENT_ID`, `COTS_DATA_PLANE_URL`, `COTS_CONTROL_PLANE_URL`,
`COTS_APPROVAL_TIMEOUT_MS`, `COTS_APPROVAL_POLL_MS`. `COTS_TENANT_ID`/`COTS_AGENT_ID` are required;
`configFromEnv()` throws if either is missing.

## `guard()` — the one function most agents need

```ts
const result = await agent.guard(
  {
    targetSystem: 'Slack',
    actionType: 'send_slack_message',
    actionName: 'Post deployment notice',
    riskScore: 15,
  },
  async () => sendToSlackForReal('#ops', 'Deployment succeeded'),
);
```

`guard()` calls the interceptor first. If `allowed`, your callback runs immediately. If `blocked`, it
never runs. If `require_approval`, the call holds and polls the control plane until a human decides (or
`approvalTimeoutMs` elapses), then runs your callback only if approved.

### `NormalizedAction` fields

| Field | Required | Description |
|---|---|---|
| `targetSystem` | yes | The system the action touches (e.g. `"Slack"`, `"Email"`, `"Wallet Ledger"`) |
| `actionType` | yes | Machine-readable action identifier (e.g. `"send_slack_message"`, `"deduct_money"`) |
| `actionName` | no | Human-readable label shown in the audit trail |
| `principalId` | no | The human/service identity the agent is acting on behalf of |
| `sessionId` | no | Groups related actions under one session/conversation |
| `dataClassification` | no | e.g. `"pii"`, `"confidential"`, `"financial"` — informs policy decisions |
| `riskScore` | no | 0-100, informs risk tiering |
| `amount` | no | For financial actions — policy thresholds evaluate against this |
| `recipient` | no | Email address, phone number, etc. — used by recipient-domain policy rules |

### Lower-level API

`guard()` composes two calls you can also use directly if you want to handle the decision yourself:

```ts
const result = await agent.intercept(action);          // just the decision, no execution
const outcome = await agent.waitForApproval(actionEventId); // 'approved' | 'denied' | 'timeout'
```

## Onboarding

Registering an organization and an agent is typically a one-time step, done through your Cots.ai
dashboard. It can also be done programmatically — `agent.controlPlane` exposes the same API the
dashboard's onboarding flow uses:

```ts
const { tenant } = await agent.controlPlane.registerTenant({ name: 'Acme Corp' });

const created = await agent.controlPlane.registerAgent({
  tenant_id: tenant.tenant_id,
  name: 'Ops Agent',
});

await agent.controlPlane.createActionSurface({
  tenant_id: tenant.tenant_id,
  agent_id: created.agent_id,
  target_system: 'Slack',
  allowed_action_types: ['send_slack_message'],
});

const pepConfig = await agent.controlPlane.activateAgent(created.agent_id);
// Use pepConfig.pep_endpoint to set dataPlaneUrl above.
```

## What this SDK does *not* do

- It doesn't send real Slack/SMS/email/payments — your `execute()` callback does that, however you like.
- It doesn't cache or retry beyond the approval poll loop — the interceptor call itself is a single
  request; if it fails, `guard()`/`intercept()` throw.
- It has no dependency on any particular agent framework (LangChain, MCP, etc.) — call `guard()` from
  wherever your agent decides to take an action, regardless of what's driving it.
- It has no dependency on any particular web framework — works the same inside Express, Fastify,
  a Next.js route handler, an AWS Lambda, or a plain CLI script.

## License

Copyright © Cots.ai. All rights reserved.
