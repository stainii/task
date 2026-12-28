import { inject, Injectable } from '@angular/core';

import { FocusWeeks } from '../domain/focus';
import { LocalStore } from '../store/local-store';
import { FocusApi } from './focus-api';
import { SyncStatus } from './sync-status';

/**
 * Fetches the focus weeks and holds them, so the Focus screen works without a connection.
 *
 * There is no stream and no cursor: each answer is complete and replaces the last one (ADR-0023). As
 * with the templates, a failed fetch leaves what is held alone.
 */
@Injectable({ providedIn: 'root' })
export class FocusService {
  private readonly api = inject(FocusApi);
  private readonly store = inject(LocalStore);
  private readonly status = inject(SyncStatus);

  async refresh(): Promise<void> {
    let weeks: FocusWeeks;
    try {
      weeks = await this.api.weeks();
    } catch {
      this.status.unreachable();
      return;
    }

    try {
      await this.store.replaceFocusWeeks(weeks);
      await this.status.succeeded();
    } catch (error) {
      this.status.storeFailed(error);
      return;
    }
    this.status.changed();
  }
}
