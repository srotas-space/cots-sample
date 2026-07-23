// Manual smoke test for @cots/sample — onboards a fresh tenant + agent
// against a real local stack (identity-tenant :8081, agent-registry :8082,
// action-gateway's Rust interceptor :9090, action-gateway's Node API :8083,
// human-approval :8089 — start them all first, e.g. via start-all.sh), then
// runs two guard() scenarios and watches the results show up live in Live
// Actions / Approvals / Audit Ledger.
//
// Usage:
//   npm run manual-test

import { ControlPlaneClient, createAgentClient } from '../src/index';

async function main() {
  const suffix = Math.random().toString(16).slice(2, 8);
  const email = `manual-test-${suffix}@example.com`;
  const password = 'Passw0rd!23';

  const onboarding = new ControlPlaneClient({
    identityTenantUrl: process.env.COTS_IDENTITY_TENANT_URL || 'http://localhost:8081/api',
    agentRegistryUrl: process.env.COTS_AGENT_REGISTRY_URL || 'http://localhost:8082/api',
    actionGatewayApiUrl: process.env.COTS_ACTION_GATEWAY_API_URL || 'http://localhost:8083/api',
    humanApprovalUrl: process.env.COTS_HUMAN_APPROVAL_URL || 'http://localhost:8089/api',
  });

  console.log('=== Onboarding a fresh tenant + agent ===');
  const { tenant } = await onboarding.registerTenant({
    name: `Manual Test Co ${suffix}`,
    admin_email: email,
    admin_password: password,
  });
  await onboarding.login(email, password);
  console.log(`Tenant: ${tenant.tenant_id}`);

  const created = await onboarding.registerAgent({ name: 'Manual Test Agent' });
  console.log(`Agent: ${created.agent_id}`);

  const { app_key: apiKey, app_secret: apiSecret } = await onboarding.generateCredentials(created.agent_id, 'Manual test key');
  console.log('Generated API key/secret (shown once).');

  await onboarding.createActionSurface({
    agent_id: created.agent_id,
    target_system: 'Slack',
    allowed_action_types: ['send_slack_message'],
  });
  await onboarding.activateAgent(created.agent_id);
  console.log('Agent activated.\n');

  const agent = createAgentClient({
    tenantId: tenant.tenant_id,
    agentId: created.agent_id,
    apiKey,
    apiSecret,
  });

  console.log(`Watch the frontend for org ${tenant.tenant_id} while this runs.\n`);

  console.log('=== 1. Routine Slack message — expect: allowed ===');
  const r1 = await agent.guard(
    { targetSystem: 'Slack', actionType: 'send_slack_message', actionName: 'Manual test message' },
    async () => {
      console.log('  [would send] "Hello from the manual test script"');
      return 'sent';
    },
  );
  console.log(r1, '\n');

  console.log('=== 2. Email to a non-cots.ai domain — expect: require_approval ===');
  console.log('This will HOLD. Go to the Approval Center for this org in the browser and click Approve/Deny —');
  console.log('this script will unblock the instant you decide.\n');
  const r2 = await agent.guard(
    {
      targetSystem: 'Email',
      actionType: 'send_email',
      actionName: 'Manual test email',
      recipient: 'someone@gmail.com',
    },
    async () => {
      console.log('  [would send] email to someone@gmail.com');
      return 'sent';
    },
  );
  console.log(r2, '\n');

  console.log('Now check Live Actions / Approvals / Audit Ledger for this org — both actions above should be there.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
