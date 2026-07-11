import type {
  ActionEventStatus, Agent, ApprovalRequest, PepConfig, TenantRegistration,
} from './types';

async function request<T>(baseUrl: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`@cots/sample: ${method} ${path} -> ${res.status}: ${text}`);
  return json as T;
}

/**
 * Onboarding + approvals surface of the control plane: register an
 * organization, register an agent under it, define action surfaces, and
 * activate. This is the "configure the interceptor" flow — see the README.
 */
export class ControlPlaneClient {
  constructor(private readonly baseUrl: string) {}

  registerTenant(body: {
    name: string; admin_email?: string; admin_name?: string; approver_email?: string; approver_name?: string;
  }): Promise<TenantRegistration> {
    return request(this.baseUrl, 'POST', '/tenants', body);
  }

  registerAgent(body: {
    tenant_id: string; name: string; business_function?: string; model_runtime?: string; risk_tier?: string; environment?: string;
  }): Promise<Agent> {
    return request(this.baseUrl, 'POST', '/agents', body);
  }

  createActionSurface(body: {
    tenant_id: string; agent_id: string; target_system: string; allowed_action_types: string[]; sensitive_action_types?: string[];
  }): Promise<unknown> {
    return request(this.baseUrl, 'POST', '/action-surfaces', body);
  }

  /** Activating an agent generates its interceptor (PEP/proxy) config — this is the actual "configure the interceptor" step. */
  activateAgent(agentId: string): Promise<PepConfig> {
    return request(this.baseUrl, 'POST', `/agents/${agentId}/activate`, {});
  }

  getAction(actionEventId: string): Promise<ActionEventStatus> {
    return request(this.baseUrl, 'GET', `/actions/${actionEventId}`);
  }

  getApprovalForAction(actionEventId: string): Promise<ApprovalRequest> {
    return request(this.baseUrl, 'GET', `/actions/${actionEventId}/approval`);
  }

  listPendingApprovals(tenantId: string): Promise<ApprovalRequest[]> {
    return request(this.baseUrl, 'GET', `/approvals?status=pending&tenant_id=${encodeURIComponent(tenantId)}`);
  }

  approve(approvalRequestId: string, reason?: string): Promise<unknown> {
    return request(this.baseUrl, 'POST', `/approvals/${approvalRequestId}/approve`, { decision_reason: reason });
  }

  deny(approvalRequestId: string, reason: string): Promise<unknown> {
    return request(this.baseUrl, 'POST', `/approvals/${approvalRequestId}/deny`, { decision_reason: reason });
  }
}
