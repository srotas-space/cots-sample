import type { ApprovalOutcome, InterceptResult, NormalizedAction, ResolvedConfig } from './types';
import type { ControlPlaneClient } from './controlPlaneClient';

/** The wire shape the Rust PEP's POST /v1/intercept actually expects. */
interface InterceptWireBody {
  tenant_id: string;
  agent_id: string;
  target_system: string;
  action_type: string;
  action_name?: string;
  principal_id?: string;
  session_id?: string;
  data_classification?: string;
  risk_score?: number;
  amount?: number;
  recipient?: string;
}

/** Calls the interceptor (PEP) for one action. Always call this before doing anything real. */
export async function intercept(config: ResolvedConfig, action: NormalizedAction): Promise<InterceptResult> {
  const body: InterceptWireBody = {
    tenant_id: config.tenantId,
    agent_id: config.agentId,
    target_system: action.targetSystem,
    action_type: action.actionType,
    action_name: action.actionName,
    principal_id: action.principalId,
    session_id: action.sessionId,
    data_classification: action.dataClassification,
    risk_score: action.riskScore,
    amount: action.amount,
    recipient: action.recipient,
  };
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (config.apiKey) headers['x-cots-api-key'] = config.apiKey;
  const res = await fetch(`${config.dataPlaneUrl}/v1/intercept`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`@cots/sample: interceptor call failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<InterceptResult>;
}

/**
 * Polls the control plane for the human decision on a held action. Returns
 * once the action_event's status leaves `held_for_approval`, or `'timeout'`
 * if nobody decides in time.
 */
export async function waitForApproval(
  config: ResolvedConfig,
  controlPlane: ControlPlaneClient,
  actionEventId: string,
): Promise<ApprovalOutcome> {
  const deadline = Date.now() + config.approvalTimeoutMs;
  while (Date.now() < deadline) {
    try {
      const action = await controlPlane.getAction(actionEventId);
      if (action.status === 'executed') return 'approved';
      if (action.status === 'denied' || action.status === 'blocked') return 'denied';
    } catch {
      // action_events row may not be persisted yet by the event processor; keep polling.
    }
    await new Promise((r) => setTimeout(r, config.approvalPollMs));
  }
  return 'timeout';
}
