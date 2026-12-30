import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { IsoDate } from '../domain/dates';
import { BaseWeek, PlanChange } from '../domain/base-week';
import { FocusWeeks } from '../domain/focus';
import { FocusChange } from '../domain/focus-changes';
import { post, SendResult } from './sync-api';

@Injectable({ providedIn: 'root' })
export class FocusApi {
  private readonly http = inject(HttpClient);

  /** This week and next week, as one answer. */
  weeks(): Promise<FocusWeeks> {
    return firstValueFrom(this.http.get<FocusWeeks>('/api/focus-weeks'));
  }

  /** What a save would do to the blocks of this week and next week. It saves nothing. */
  previewBaseWeek(week: BaseWeek): Promise<PlanChange[]> {
    return firstValueFrom(this.http.post<PlanChange[]>('/api/base-week/preview', week));
  }

  async saveBaseWeek(week: BaseWeek): Promise<void> {
    await firstValueFrom(this.http.put('/api/base-week', week));
  }

  async turnDayOff(day: IsoDate, since: Date): Promise<void> {
    await firstValueFrom(this.http.put(`/api/days-off/${day}`, { since: since.toISOString() }));
  }

  async turnDayOn(day: IsoDate): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/days-off/${day}`));
  }

  send(change: FocusChange): Promise<SendResult> {
    return post(this.http, '/api/focus-changes', change);
  }
}
