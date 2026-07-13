import type { AgentSdkConfig, ResolvedConfig } from './types';

export function resolveConfig(config: AgentSdkConfig): ResolvedConfig {
  if (!config.tenantId) throw new Error('@cots/sample: tenantId is required');
  if (!config.agentId) throw new Error('@cots/sample: agentId is required');
  return {
    tenantId: config.tenantId,
    agentId: config.agentId,
    dataPlaneUrl: config.dataPlaneUrl ?? 'http://localhost:9090',
    controlPlaneUrl: config.controlPlaneUrl ?? 'http://localhost:8080/api',
    approvalTimeoutMs: config.approvalTimeoutMs ?? 30_000,
    approvalPollMs: config.approvalPollMs ?? 2_000,
    apiKey: config.apiKey,
  };
}

/**
 * Convenience loader for the common env-var convention, so an agent can just
 * do `createAgentClient(configFromEnv())` instead of wiring process.env
 * itself. Does NOT load a .env file — bring your own dotenv if you want one.
 */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): AgentSdkConfig {
  const tenantId = env.COTS_TENANT_ID;
  const agentId = env.COTS_AGENT_ID;
  if (!tenantId) throw new Error('@cots/sample: COTS_TENANT_ID is not set');
  if (!agentId) throw new Error('@cots/sample: COTS_AGENT_ID is not set');
  return {
    tenantId,
    agentId,
    dataPlaneUrl: env.COTS_DATA_PLANE_URL || undefined,
    controlPlaneUrl: env.COTS_CONTROL_PLANE_URL || undefined,
    approvalTimeoutMs: env.COTS_APPROVAL_TIMEOUT_MS ? Number(env.COTS_APPROVAL_TIMEOUT_MS) : undefined,
    approvalPollMs: env.COTS_APPROVAL_POLL_MS ? Number(env.COTS_APPROVAL_POLL_MS) : undefined,
    apiKey: env.COTS_API_KEY || undefined,
  };
}
