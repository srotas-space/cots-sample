import type { AgentSdkConfig, GovernedResult, InterceptResult, NormalizedAction } from './types';
import { resolveConfig } from './config';
import { ControlPlaneClient } from './controlPlaneClient';
import { intercept, waitForApproval } from './interceptor';

export class AgentClient {
  readonly controlPlane: ControlPlaneClient;
  private readonly config: ReturnType<typeof resolveConfig>;

  constructor(config: AgentSdkConfig) {
    this.config = resolveConfig(config);
    this.controlPlane = new ControlPlaneClient(this.config.controlPlaneUrl, this.config.apiKey);
  }

  /** Raw interceptor call. Prefer `guard()` unless you need to handle the decision yourself. */
  intercept(action: NormalizedAction): Promise<InterceptResult> {
    return intercept(this.config, action);
  }

  /** Poll until a held action_event resolves, or 'timeout'. */
  waitForApproval(actionEventId: string): Promise<'approved' | 'denied' | 'timeout'> {
    return waitForApproval(this.config, this.controlPlane, actionEventId);
  }

  /**
   * The one function most agents actually want: call the interceptor, then
   * obey the decision. If allowed, runs `execute()` immediately. If blocked,
   * `execute()` never runs. If it requires approval, holds until a human (or
   * the Approval Center) decides, then runs `execute()` only if approved.
   */
  async guard<T>(action: NormalizedAction, execute: () => Promise<T> | T): Promise<GovernedResult<T>> {
    const result = await this.intercept(action);

    if (result.decision === 'blocked') {
      return { actionEventId: result.action_event_id, decision: result.decision, outcome: 'blocked', matchedRules: result.matched_rules };
    }
    if (result.decision === 'allowed') {
      const detail = await execute();
      return { actionEventId: result.action_event_id, decision: result.decision, outcome: 'executed', matchedRules: result.matched_rules, detail };
    }

    const outcome = await this.waitForApproval(result.action_event_id);
    if (outcome === 'approved') {
      const detail = await execute();
      return { actionEventId: result.action_event_id, decision: result.decision, outcome: 'executed', matchedRules: result.matched_rules, detail };
    }
    return {
      actionEventId: result.action_event_id,
      decision: result.decision,
      outcome: outcome === 'timeout' ? 'timeout' : 'blocked',
      matchedRules: result.matched_rules,
    };
  }
}

export function createAgentClient(config: AgentSdkConfig): AgentClient {
  return new AgentClient(config);
}
