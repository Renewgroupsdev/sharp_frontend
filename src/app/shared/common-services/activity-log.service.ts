import { Injectable } from '@angular/core';

/**
 * Kept so every module can keep calling `record(module, text)`. The audit trail itself is written by the Laravel API
 * (`audit_logs`, shown on Logs Management through GET /audit-logs), so nothing is stored in the browser any more:
 * a per-browser copy was neither central nor reliable.
 */
@Injectable({ providedIn: 'root' })
export class ActivityLogService {
  /** No-op: the API records the action when the matching request succeeds. */
  record(_module: string, _text: string): void { /* audited server-side */ }
}
