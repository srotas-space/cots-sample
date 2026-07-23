import type { ApprovalOutcome, InterceptResult, NormalizedAction, PingResult, ResolvedConfig } from './types';

/** The wire shape the Rust PEP's POST /v1/intercept actually expects for the
 * action itself -- identity (agent/tenant/credential) now travels in
 * headers instead (see intercept() below), not duplicated in this body. */
interface InterceptWireBody {
  target_system: string;
  action_type: string;
  action_name?: string;
  principal_id?: string;
  session_id?: string;
  data_classification?: string;
  risk_score?: number;
  amount?: number;
  recipient?: string;
  prompt?: string;
}

function agentIdentityHeaders(config: ResolvedConfig): Record<string, string> {
  return {
    AgentID: config.agentId,
    TenantID: config.tenantId,
    APIKEY: config.apiKey,
    SECRET: config.apiSecret,
  };
}

/** Calls the interceptor (PEP) for one action. Always call this before doing anything real. */
export async function intercept(config: ResolvedConfig, action: NormalizedAction): Promise<InterceptResult> {
  const body: InterceptWireBody = {
    target_system: action.targetSystem,
    action_type: action.actionType,
    action_name: action.actionName,
    principal_id: action.principalId,
    session_id: action.sessionId,
    data_classification: action.dataClassification,
    risk_score: action.riskScore,
    amount: action.amount,
    recipient: action.recipient,
    prompt: action.prompt,
  };
  const res = await fetch(`${config.actionGatewayApiUrl}/v1/intercept`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...agentIdentityHeaders(config) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`@cots/sample: interceptor call failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<InterceptResult>;
}

interface ActionStatus {
  action_event_id: string;
  status: string;
  policy_decision: string | null;
}

/** Checks a held action's current status, authenticating as this agent
 * itself (same headers as intercept()) -- action-gateway's Node API accepts
 * an agent's own credential for this one lookup, scoped to actions it owns. */
async function getActionStatus(config: ResolvedConfig, actionEventId: string): Promise<ActionStatus> {
  const res = await fetch(`${config.actionGatewayApiUrl}/actions/${actionEventId}`, {
    headers: agentIdentityHeaders(config),
  });
  if (!res.ok) throw new Error(`@cots/sample: action status lookup failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<ActionStatus>;
}

/**
 * Polls for the human decision on a held action, authenticating as this
 * agent itself -- no session/login involved. Returns once the action's
 * status leaves `held_for_approval`, or `'timeout'` if nobody decides in
 * time.
 */
export async function waitForApproval(config: ResolvedConfig, actionEventId: string): Promise<ApprovalOutcome> {
  const deadline = Date.now() + config.approvalTimeoutMs;
  while (Date.now() < deadline) {
    try {
      const action = await getActionStatus(config, actionEventId);
      if (action.status === 'executed') return 'approved';
      if (action.status === 'denied' || action.status === 'blocked') return 'denied';
    } catch {
      // action_events row may not be persisted yet by the event processor; keep polling.
    }
    await new Promise((r) => setTimeout(r, config.approvalPollMs));
  }
  return 'timeout';
}

/**
 * Liveness ping, authenticating as this agent itself (same headers as
 * intercept()). Confirms the agent's credentials are valid and (best-effort,
 * server-side) refreshes its "last seen" timestamp on the dashboard.
 */
export async function ping(
  config: ResolvedConfig,
  info?: { host?: string; region?: string; runtime_version?: string },
): Promise<PingResult> {
  const res = await fetch(`${config.actionGatewayApiUrl}/heartbeat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...agentIdentityHeaders(config) },
    body: JSON.stringify(info ?? {}),
  });
  if (!res.ok) throw new Error(`@cots/sample: ping failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<PingResult>;
}
