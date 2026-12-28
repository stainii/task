import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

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

  send(change: FocusChange): Promise<SendResult> {
    return post(this.http, '/api/focus-changes', change);
  }
}
