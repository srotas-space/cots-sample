import type {
  ActionEventStatus, Agent, ApprovalRequest, LoginResult, PepConfig, TenantRegistration,
} from './types';

/**
 * Onboarding + approvals surface of the control plane: register an
 * organization, register an agent under it, define action surfaces, and
 * activate. This is the "configure the interceptor" flow — see the README.
 *
 * Every route except POST /tenants and POST /auth/login now requires auth
 * (control-plane derives tenant scope from a verified session or agent API
 * key, never from a client-supplied tenant_id). A script driving this class
 * end-to-end (register org -> register agent -> ...) has no API key yet at
 * that point, so it must log in as the org's admin first -- call login()
 * right after registerTenant() and before anything else.
 */
export class ControlPlaneClient {
  private sessionCookie: string | undefined;

  /**
   * apiKey is optional and is what lets an agent's OWN polling calls
   * (waitForApproval -> getAction, see agentClient.ts) authenticate as
   * itself -- without it, those calls have no credential at all and every
   * poll silently 401s, which reads exactly like "the row isn't persisted
   * yet" and just times out with no obvious cause.
   */
  constructor(private readonly baseUrl: string, private readonly apiKey?: string) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.sessionCookie) headers.cookie = this.sessionCookie;
    if (this.apiKey) headers['x-cots-api-key'] = this.apiKey;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`@cots/sample: ${method} ${path} -> ${res.status}: ${text}`);
    return json as T;
  }

  registerTenant(body: {
    name: string; admin_email?: string; admin_name?: string; admin_password?: string;
    approver_email?: string; approver_name?: string;
  }): Promise<TenantRegistration> {
    return this.request('POST', '/tenants', body);
  }

  /**
   * Logs in as a user (the admin from registerTenant(), typically) and
   * stores the session cookie for every subsequent call this client makes
   * -- fetch doesn't manage cookies across separate calls the way a
   * browser does, so this class does it manually.
   */
  async login(email: string, password: string): Promise<LoginResult> {
    const res = await fetch(`${this.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`@cots/sample: POST /auth/login -> ${res.status}: ${text}`);
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.sessionCookie = setCookie.split(';')[0];
    return JSON.parse(text) as LoginResult;
  }

  registerAgent(body: {
    name: string; business_function?: string; model_runtime?: string; risk_tier?: string; environment?: string;
  }): Promise<Agent> {
    return this.request('POST', '/agents', body);
  }

  createActionSurface(body: {
    agent_id: string; target_system: string; allowed_action_types: string[]; sensitive_action_types?: string[];
  }): Promise<unknown> {
    return this.request('POST', '/action-surfaces', body);
  }

  /** Activating an agent generates its interceptor (PEP/proxy) config — this is the actual "configure the interceptor" step. */
  activateAgent(agentId: string): Promise<PepConfig> {
    return this.request('POST', `/agents/${agentId}/activate`, {});
  }

  getAction(actionEventId: string): Promise<ActionEventStatus> {
    return this.request('GET', `/actions/${actionEventId}`);
  }

  getApprovalForAction(actionEventId: string): Promise<ApprovalRequest> {
    return this.request('GET', `/actions/${actionEventId}/approval`);
  }

  listPendingApprovals(tenantId: string): Promise<ApprovalRequest[]> {
    return this.request('GET', `/approvals?status=pending&tenant_id=${encodeURIComponent(tenantId)}`);
  }

  approve(approvalRequestId: string, reason?: string): Promise<unknown> {
    return this.request('POST', `/approvals/${approvalRequestId}/approve`, { decision_reason: reason });
  }

  deny(approvalRequestId: string, reason: string): Promise<unknown> {
    return this.request('POST', `/approvals/${approvalRequestId}/deny`, { decision_reason: reason });
  }
}
