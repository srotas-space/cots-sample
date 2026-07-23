import type { AgentSdkConfig, GovernedResult, InterceptResult, NormalizedAction, PingResult } from './types';
import { resolveConfig } from './config';
import { intercept, ping, waitForApproval } from './interceptor';

export class AgentClient {
  private readonly config: ReturnType<typeof resolveConfig>;
  private heartbeatTimer?: ReturnType<typeof setInterval>;

  constructor(config: AgentSdkConfig) {
    this.config = resolveConfig(config);
    // True minimal setup: constructing the client is enough on its own to
    // keep "Last seen" fresh, no separate startHeartbeat() call needed.
    // Opt out via `autoPing: false` in the config passed in.
    if (this.config.autoPing) {
      this.startHeartbeat({ intervalMs: this.config.autoPingIntervalMs, info: this.config.autoPingInfo });
    }
  }

  /** Raw interceptor call. Prefer `guard()` unless you need to handle the decision yourself. */
  intercept(action: NormalizedAction): Promise<InterceptResult> {
    return intercept(this.config, action);
  }

  /** Poll until a held action_event resolves, or 'timeout'. Authenticates as this agent itself -- no login needed. */
  waitForApproval(actionEventId: string): Promise<'approved' | 'denied' | 'timeout'> {
    return waitForApproval(this.config, actionEventId);
  }

  /** Liveness ping -- confirms this agent's credentials are valid and keeps its dashboard "last seen" fresh. */
  ping(info?: { host?: string; region?: string; runtime_version?: string }): Promise<PingResult> {
    return ping(this.config, info);
  }

  /**
   * Starts calling `ping()` in the background -- once immediately, then
   * every `intervalMs` (default 60s) -- so a deployed agent doesn't have to
   * wire up its own `setInterval`. This is what keeps "Last seen" fresh on
   * the dashboard for as long as the process is running. Idempotent:
   * calling it again while already running is a no-op. A failed ping is
   * passed to `onError` (default: logged to console.error) rather than
   * thrown, since there's no caller here to catch it -- a rotated/expired
   * credential would otherwise 401 silently forever, with "Last seen" just
   * going stale and no indication why.
   */
  startHeartbeat(options?: {
    info?: { host?: string; region?: string; runtime_version?: string };
    intervalMs?: number;
    onSuccess?: (result: PingResult) => void;
    onError?: (err: unknown) => void;
  }): void {
    if (this.heartbeatTimer) return;
    const info = options?.info;
    const onSuccess = options?.onSuccess ?? (() => {});
    const onError = options?.onError ?? ((err: unknown) => {
      // eslint-disable-next-line no-console
      console.error('@cots/sample: background ping failed:', err instanceof Error ? err.message : err);
    });
    const tick = () => {
      this.ping(info).then(onSuccess, onError);
    };
    tick();
    this.heartbeatTimer = setInterval(tick, options?.intervalMs ?? 60_000);
    // Don't let this background ping keep an otherwise-idle process alive
    // (e.g. a short-lived script or serverless invocation) -- no-op in
    // environments (browsers) where timers aren't unref-able.
    this.heartbeatTimer.unref?.();
  }

  /** Stops a `startHeartbeat()` loop. Safe to call even if none is running. */
  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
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

/**
 * Preferred name for `createAgentClient()` -- same client, same behavior.
 * `resolveConfig()` runs synchronously here, so a missing or malformed
 * value throws immediately at this call, not on the first real `guard()`.
 *
 *   import { configFromEnv, createCotsClient } from '@cots/sample';
 *   const cots = createCotsClient(configFromEnv());
 *   await cots.guard(action, execute);
 */
export function createCotsClient(config: AgentSdkConfig): AgentClient {
  return new AgentClient(config);
}
