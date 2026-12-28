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

  /** Counts what makes an answer that is still under way too old to use. */
  private newest = 0;

  /**
   * Does nothing without a radio: a request that cannot succeed is no news about the server. The radio
   * coming back asks again.
   */
  async refresh(): Promise<void> {
    if (!this.status.online()) {
      return;
    }
    const asked = ++this.newest;

    let weeks: FocusWeeks;
    try {
      weeks = await this.api.weeks();
    } catch {
      this.status.unreachable();
      return;
    }
    if (asked !== this.newest) {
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

  /**
   * The server took a change. An answer it wrote before that does not have the change, and would take
   * the tick off the screen again.
   */
  ignoreEarlierAnswers(): void {
    this.newest++;
  }
}
