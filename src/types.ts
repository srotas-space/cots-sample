export interface AgentSdkConfig {
  /** Which organization this agent belongs to. */
  tenantId: string;
  /** This agent's own ID, from onboarding/activation. */
  agentId: string;
  /** This agent's own API key, from POST /agents/:id/credentials/rotate. */
  apiKey: string;
  /** This agent's own API secret, from POST /agents/:id/credentials/rotate. */
  apiSecret: string;
  /** The one base URL every SDK call goes through -- action-gateway's Node
   * API, which itself forwards /v1/intercept to the Rust interceptor and
   * /heartbeat to agent-heartbeat (both re-verify this agent's credentials
   * independently). Defaults to http://localhost:8083/api. */
  actionGatewayApiUrl?: string;
  /** How long guard()/waitForApproval() will hold on a require_approval action before giving up. Default 30s. */
  approvalTimeoutMs?: number;
  /** Poll interval while waiting for a held action's decision. Default 2s. */
  approvalPollMs?: number;
  /** Whether the client automatically starts pinging in the background as
   * soon as it's constructed -- true minimal setup: `createCotsClient(configFromEnv())`
   * alone is enough to keep "Last seen" fresh, no separate startHeartbeat()
   * call needed. Default true. Set false to opt out (e.g. to call ping()/
   * startHeartbeat() yourself with custom timing or callbacks). */
  autoPing?: boolean;
  /** Interval for the automatic ping loop, in ms. Default 60_000. */
  autoPingIntervalMs?: number;
  /** host/region/runtime_version sent with each automatic ping. */
  autoPingInfo?: { host?: string; region?: string; runtime_version?: string };
}

export interface ResolvedConfig extends Required<Pick<AgentSdkConfig, 'tenantId' | 'agentId' | 'apiKey' | 'apiSecret'>> {
  actionGatewayApiUrl: string;
  approvalTimeoutMs: number;
  approvalPollMs: number;
  autoPing: boolean;
  autoPingIntervalMs: number;
  autoPingInfo?: { host?: string; region?: string; runtime_version?: string };
}

/** The normalized action context sent to POST /v1/intercept, before execution. */
export interface NormalizedAction {
  targetSystem: string;
  actionType: string;
  actionName?: string;
  principalId?: string;
  sessionId?: string;
  dataClassification?: string;
  riskScore?: number;
  amount?: number;
  /** Recipient identifier (email address, phone number, etc.) — used by recipient-domain-style policy rules. */
  recipient?: string;
  /** The agent's actual instruction/content, when available — scanned server-side for prompt-injection patterns. Omit for actions with no associated text (e.g. a pure API call). */
  prompt?: string;
}

export type PolicyDecision = 'allowed' | 'blocked' | 'require_approval';

export interface InterceptResult {
  action_event_id: string;
  tenant_id: string;
  decision: PolicyDecision;
  status: string;
  matched_rules: string[];
  latency_ms: number;
}

export type ApprovalOutcome = 'approved' | 'denied' | 'timeout';

export interface GovernedResult<T = unknown> {
  actionEventId: string;
  decision: PolicyDecision;
  outcome: 'executed' | 'blocked' | 'timeout';
  matchedRules: string[];
  detail?: T;
}

// ---- Control-plane onboarding / approvals surface ----

export interface Tenant { tenant_id: string; name: string; }
export interface OrgUser { user_id: string; email: string; }
export interface TenantRegistration { tenant: Tenant; admin_user: OrgUser; approver_user: OrgUser; }

export interface Agent {
  agent_id: string;
  tenant_id: string;
  name: string;
  status: string;
  environment_id: string | null;
  permissions: string[];
}

/**
 * Returned once by POST /agents/:id/credentials/rotate (also doubles as
 * "generate the first key" -- there's nothing to revoke yet the first time).
 * Store these; they are never shown again.
 */
export interface AgentCredentials {
  credential_id: string;
  app_key: string;
  app_secret: string;
}

export interface PepConfig {
  agent_id: string;
  tenant_id: string;
  environment: string;
  policy_set_id: string;
  pep_endpoint: string;
  approval_mode: string;
  audit_mode: string;
  connector_id: string | null;
}

export interface ActionEventStatus { action_event_id: string; status: string; policy_decision: string | null; }

/** Returned by ping() -- confirms this agent's credentials are valid and
 * live, and (best-effort, server-side) refreshes its "last seen" timestamp. */
export interface PingResult {
  pong: true;
  agent_id: string;
  tenant_id: string;
  status: 'online' | 'offline' | 'degraded';
  last_heartbeat_at: string | null;
}
export interface ApprovalRequest { approval_request_id: string; action_event_id: string; status: string; }

export interface LoginResult {
  user: { user_id: string; tenant_id: string; email: string; name: string };
  role_ids: string[];
}
