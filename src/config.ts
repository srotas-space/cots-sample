import type { AgentSdkConfig, ResolvedConfig } from './types';

// Presence is checked by whoever builds the raw config (configFromEnv()
// below, or the caller's own object literal); this function is the single
// choke point that validates *shape* regardless of where the values came
// from, so `createAgentClient()`/`createCotsClient()` fails fast on a
// mistyped or swapped value instead of the first real API call throwing a
// confusing 401/network error much later. Never echoes apiKey/apiSecret
// themselves in an error message -- only the field name.
const TENANT_ID_RE = /^ten_/;
const AGENT_ID_RE = /^agt_/;
const API_KEY_RE = /_key_[0-9a-f]+$/i;
const API_SECRET_RE = /_secret_[0-9a-f]+$/i;

function assertValidUrl(field: string, value: string): void {
  try {
    new URL(value);
  } catch {
    throw new Error(`@cots/sample: ${field} is not a valid URL: ${value}`);
  }
}

export function resolveConfig(config: AgentSdkConfig): ResolvedConfig {
  if (!config.tenantId) throw new Error('@cots/sample: tenantId is required');
  if (!config.agentId) throw new Error('@cots/sample: agentId is required');
  if (!config.apiKey) throw new Error('@cots/sample: apiKey is required');
  if (!config.apiSecret) throw new Error('@cots/sample: apiSecret is required');

  if (!TENANT_ID_RE.test(config.tenantId)) {
    throw new Error(`@cots/sample: tenantId looks malformed (expected "ten_...", got "${config.tenantId}")`);
  }
  if (!AGENT_ID_RE.test(config.agentId)) {
    throw new Error(`@cots/sample: agentId looks malformed (expected "agt_...", got "${config.agentId}")`);
  }
  if (!API_KEY_RE.test(config.apiKey)) {
    throw new Error('@cots/sample: apiKey looks malformed (expected "..._key_<hex>")');
  }
  if (!API_SECRET_RE.test(config.apiSecret)) {
    throw new Error('@cots/sample: apiSecret looks malformed (expected "..._secret_<hex>")');
  }

  const actionGatewayApiUrl = config.actionGatewayApiUrl ?? 'http://localhost:8083/api';
  assertValidUrl('actionGatewayApiUrl', actionGatewayApiUrl);

  return {
    tenantId: config.tenantId,
    agentId: config.agentId,
    apiKey: config.apiKey,
    apiSecret: config.apiSecret,
    actionGatewayApiUrl,
    approvalTimeoutMs: config.approvalTimeoutMs ?? 30_000,
    approvalPollMs: config.approvalPollMs ?? 2_000,
    autoPing: config.autoPing ?? true,
    autoPingIntervalMs: config.autoPingIntervalMs ?? 60_000,
    autoPingInfo: config.autoPingInfo,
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
  const apiKey = env.COTS_API_KEY;
  const apiSecret = env.COTS_API_SECRET;
  if (!tenantId) throw new Error('@cots/sample: COTS_TENANT_ID is not set');
  if (!agentId) throw new Error('@cots/sample: COTS_AGENT_ID is not set');
  if (!apiKey) throw new Error('@cots/sample: COTS_API_KEY is not set');
  if (!apiSecret) throw new Error('@cots/sample: COTS_API_SECRET is not set');
  return {
    tenantId,
    agentId,
    apiKey,
    apiSecret,
    actionGatewayApiUrl: env.COTS_ACTION_GATEWAY_API_URL || undefined,
    approvalTimeoutMs: env.COTS_APPROVAL_TIMEOUT_MS ? Number(env.COTS_APPROVAL_TIMEOUT_MS) : undefined,
    approvalPollMs: env.COTS_APPROVAL_POLL_MS ? Number(env.COTS_APPROVAL_POLL_MS) : undefined,
    autoPing: env.COTS_AUTO_PING === 'false' ? false : undefined,
    autoPingIntervalMs: env.COTS_AUTO_PING_INTERVAL_MS ? Number(env.COTS_AUTO_PING_INTERVAL_MS) : undefined,
  };
}
