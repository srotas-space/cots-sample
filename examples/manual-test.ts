// Manual smoke test for @cots/sample — point it at any tenant_id/agent_id/
// api_key you onboarded through the frontend panel's wizard and watch the
// results show up live in Live Actions / Approvals / Audit Ledger.
//
// Usage:
//   TENANT_ID=ten_xxx AGENT_ID=agt_xxx COTS_API_KEY=cots_sk_xxx npm run manual-test
//   npm run manual-test -- ten_xxx agt_xxx cots_sk_xxx

import { createAgentClient } from '../src/index';

const tenantId = process.env.TENANT_ID || process.argv[2];
const agentId = process.env.AGENT_ID || process.argv[3];
const apiKey = process.env.COTS_API_KEY || process.argv[4];

if (!tenantId || !agentId || !apiKey) {
  console.error('Usage: TENANT_ID=ten_xxx AGENT_ID=agt_xxx COTS_API_KEY=cots_sk_xxx npm run manual-test');
  console.error('   or: npm run manual-test -- ten_xxx agt_xxx cots_sk_xxx');
  console.error('(the API key is shown once when you onboard the agent in the frontend wizard)');
  process.exit(1);
}

const agent = createAgentClient({ tenantId, agentId, apiKey });

async function main() {
  console.log(`Testing agent ${agentId} in org ${tenantId}`);
  console.log('Watch the frontend at http://localhost:3100 while this runs.\n');

  console.log('=== 1. Routine Slack message — expect: allowed ===');
  const r1 = await agent.guard(
    { targetSystem: 'Slack', actionType: 'send_slack_message', actionName: 'Manual GUI test message' },
    async () => {
      console.log('  [would send] "Hello from the manual test script"');
      return 'sent';
    },
  );
  console.log(r1, '\n');

  console.log('=== 2. Email to a non-cots.ai domain — expect: require_approval ===');
  console.log('This will HOLD. Go to the Approval Center tab for this org in the browser and click Approve/Deny —');
  console.log('this script will unblock the instant you decide.\n');
  const r2 = await agent.guard(
    {
      targetSystem: 'Email',
      actionType: 'send_email',
      actionName: 'Manual GUI test email',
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
