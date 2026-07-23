import type {
  Agent, AgentCredentials, ActionEventStatus, ApprovalRequest, LoginResult, PepConfig, TenantRegistration,
} from './types';

export interface ControlPlaneUrls {
  identityTenantUrl: string;
  agentRegistryUrl: string;
  actionGatewayApiUrl: string;
  humanApprovalUrl: string;
}

export interface OnboardAgentParams {
  /** New tenant's display name, e.g. "Node Agent Demo abc123". */
  tenantName: string;
  /** Omit to let identity-tenant auto-generate one (returned as the result's `adminEmail`). */
  adminEmail?: string;
  adminName?: string;
  /** Required to log in right after registering -- a WorkOS-only tenant has no local password to log in with. */
  adminPassword: string;
  agentName: string;
  targetSystem: string;
  allowedActionTypes: string[];
  environmentId?: string;
}

export interface OnboardAgentResult {
  tenantId: string;
  adminEmail: string;
  agentId: string;
  apiKey: string;
  apiSecret: string;
}

/**
 * Onboarding + approvals surface, split across the real services that own
 * each piece: identity-tenant (tenants/auth), agent-registry (agents/
 * credentials/action-surfaces), action-gateway's Node API (action_event
 * status), human-approval (approvals). This is the "configure the
 * interceptor" flow — see the README.
 *
 * Every route except POST /tenants and POST /auth/login requires a signed-in
 * session (never an agent's own API key/secret — that credential is only
 * ever used against the data-plane interceptor, see interceptor.ts). A
 * script driving this class end-to-end (register org -> register agent ->
 * ...) has no session yet at that point, so it must log in as the org's
 * admin first — call login() right after registerTenant() and before
 * anything else. The session cookie captured there is then reused for every
 * subsequent call this client instance makes, including approval polling.
 */
export class ControlPlaneClient {
  private sessionCookie: string | undefined;

  constructor(private readonly urls: ControlPlaneUrls) {}

  private async request<T>(baseUrl: string, method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.sessionCookie) headers.cookie = this.sessionCookie;
    const res = await fetch(`${baseUrl}${path}`, {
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
    return this.request(this.urls.identityTenantUrl, 'POST', '/tenants', body);
  }

  /**
   * Logs in as a user (the admin from registerTenant(), typically) and
   * stores the session cookie for every subsequent call this client makes
   * -- fetch doesn't manage cookies across separate calls the way a
   * browser does, so this class does it manually.
   */
  async login(email: string, password: string): Promise<LoginResult> {
    const res = await fetch(`${this.urls.identityTenantUrl}/auth/login`, {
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

  /** Creates an agent -- no credential yet, that's a separate explicit step (see generateCredentials()). */
  registerAgent(body: {
    name: string; environment_id?: string; permissions?: string[];
    business_function?: string; model_runtime?: string; risk_tier?: string;
  }): Promise<Agent> {
    return this.request(this.urls.agentRegistryUrl, 'POST', '/agents', body);
  }

  /**
   * Mints a new API key/secret pair for this agent. Returned once — store
   * it, it is never shown again. Starts `inactive` -- call
   * `activateCredential()` (onboardAgent() already does this for you) to
   * make it the one this agent actually authenticates with. `tag` is
   * required by agent-registry (the only way a human tells keys apart on
   * the API Keys tab).
   */
  generateCredentials(agentId: string, tag: string): Promise<AgentCredentials> {
    return this.request(this.urls.agentRegistryUrl, 'POST', `/agents/${agentId}/credentials/rotate`, { tag });
  }

  /**
   * Makes this credential the agent's active one, deactivating whatever
   * else was active (only one can be active at a time).
   */
  activateCredential(agentId: string, credentialId: string): Promise<unknown> {
    return this.request(this.urls.agentRegistryUrl, 'POST', `/agents/${agentId}/credentials/${credentialId}/activate`, {});
  }

  createActionSurface(body: {
    agent_id: string; target_system: string; allowed_action_types: string[]; sensitive_action_types?: string[];
  }): Promise<unknown> {
    return this.request(this.urls.agentRegistryUrl, 'POST', '/action-surfaces', body);
  }

  /** Activating an agent generates its interceptor (PEP/proxy) config — this is the actual "configure the interceptor" step. */
  activateAgent(agentId: string): Promise<PepConfig> {
    return this.request(this.urls.agentRegistryUrl, 'POST', `/agents/${agentId}/activate`, {});
  }

  getAction(actionEventId: string): Promise<ActionEventStatus> {
    return this.request(this.urls.actionGatewayApiUrl, 'GET', `/actions/${actionEventId}`);
  }

  getApprovalForAction(actionEventId: string): Promise<ApprovalRequest> {
    return this.request(this.urls.actionGatewayApiUrl, 'GET', `/actions/${actionEventId}/approval`);
  }

  listPendingApprovals(tenantId: string): Promise<ApprovalRequest[]> {
    return this.request(this.urls.humanApprovalUrl, 'GET', `/approvals?status=pending&tenant_id=${encodeURIComponent(tenantId)}`);
  }

  approve(approvalRequestId: string, reason?: string): Promise<unknown> {
    return this.request(this.urls.humanApprovalUrl, 'POST', `/approvals/${approvalRequestId}/approve`, { decision_reason: reason });
  }

  deny(approvalRequestId: string, reason: string): Promise<unknown> {
    return this.request(this.urls.humanApprovalUrl, 'POST', `/approvals/${approvalRequestId}/deny`, { decision_reason: reason });
  }

  /**
   * The full one-time setup sequence a fresh sample/demo agent needs --
   * register a tenant, log in as its admin, register an agent, mint its
   * credentials, grant it an action surface, and activate it -- composed
   * into a single call so a script like `onboard.ts` doesn't have to
   * hand-chain all six steps itself. Returns just the four values a
   * deployed `AgentClient` needs (tenantId/agentId/apiKey/apiSecret).
   */
  async onboardAgent(params: OnboardAgentParams): Promise<OnboardAgentResult> {
    const { tenant, admin_user } = await this.registerTenant({
      name: params.tenantName,
      admin_email: params.adminEmail,
      admin_name: params.adminName,
      admin_password: params.adminPassword,
    });
    await this.login(admin_user.email, params.adminPassword);

    const agent = await this.registerAgent({ name: params.agentName, environment_id: params.environmentId });
    const { credential_id: credentialId, app_key: apiKey, app_secret: apiSecret } = await this.generateCredentials(agent.agent_id, 'Initial key');
    await this.activateCredential(agent.agent_id, credentialId);

    await this.createActionSurface({
      agent_id: agent.agent_id,
      target_system: params.targetSystem,
      allowed_action_types: params.allowedActionTypes,
    });
    await this.activateAgent(agent.agent_id);

    return { tenantId: tenant.tenant_id, adminEmail: admin_user.email, agentId: agent.agent_id, apiKey, apiSecret };
  }
}
