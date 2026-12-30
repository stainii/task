import { computed, inject, Injectable } from '@angular/core';

import { BaseWeek, PlanChange } from '../domain/base-week';
import { IsoDate } from '../domain/dates';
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

  /** Whether the base week and the days off can be changed now. Like a template, that is online only (ADR-0023). */
  readonly writable = computed(() => this.status.online() && this.status.reachable());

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

  previewBaseWeek(week: BaseWeek): Promise<PlanChange[]> {
    return this.api.previewBaseWeek(week);
  }

  /** Saves the base week, and fetches the weeks that follow from it. */
  async saveBaseWeek(week: BaseWeek): Promise<void> {
    await this.api.saveBaseWeek(week);
    await this.refresh();
  }

  /** Turns a day off from this moment, and fetches the weeks again. */
  async turnDayOff(day: IsoDate, since: Date): Promise<void> {
    await this.api.turnDayOff(day, since);
    await this.refresh();
  }

  async turnDayOn(day: IsoDate): Promise<void> {
    await this.api.turnDayOn(day);
    await this.refresh();
  }

  /**
   * The server took a change. An answer it wrote before that does not have the change, and would take
   * the tick off the screen again.
   */
  ignoreEarlierAnswers(): void {
    this.newest++;
  }
}
