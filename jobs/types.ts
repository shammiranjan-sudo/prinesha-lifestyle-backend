/**
 * Foundation contract for background jobs. No queue/scheduler
 * (BullMQ, Inngest, cron, …) is selected yet — that's an infrastructure
 * decision to make alongside the first real job. This interface exists so
 * job handlers can be written against a stable shape regardless of which
 * runner eventually executes them.
 */
export interface Job<TPayload = unknown> {
  name: string;
  run(payload: TPayload): Promise<void>;
}
