export interface AgentSdkConfig {
  /** Which organization this agent belongs to. */
  tenantId: string;
  /** This agent's own ID, from onboarding/activation. */
  agentId: string;
  /** The interceptor (Rust PEP/PDP) base URL. Defaults to http://localhost:9090. */
  dataPlaneUrl?: string;
  /** The control plane API base URL, used for onboarding + approval polling. Defaults to http://localhost:8080/api. */
  controlPlaneUrl?: string;
  /** How long guard()/waitForApproval() will hold on a require_approval action before giving up. Default 30s. */
  approvalTimeoutMs?: number;
  /** Poll interval while waiting for a held action's decision. Default 2s. */
  approvalPollMs?: number;
  /**
   * This agent's API key, returned once in POST /agents's response at
   * registration time. Required once the data plane has auth enabled;
   * omit only against a data plane still running with no auth configured.
   */
  apiKey?: string;
}

export interface ResolvedConfig extends Required<Pick<AgentSdkConfig, 'tenantId' | 'agentId'>> {
  dataPlaneUrl: string;
  controlPlaneUrl: string;
  approvalTimeoutMs: number;
  approvalPollMs: number;
  apiKey?: string;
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
  status: string;
  /** Only present in POST /agents's response, shown once -- store it, it is never returned again. */
  api_key?: string;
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
export interface ApprovalRequest { approval_request_id: string; action_event_id: string; status: string; }

export interface LoginResult {
  user: { user_id: string; tenant_id: string; email: string; name: string };
  role_ids: string[];
}
