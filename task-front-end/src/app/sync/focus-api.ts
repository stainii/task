import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FocusWeeks } from '../domain/focus';

/** `GET /api/focus-weeks`: this week and next week, as one answer. */
@Injectable({ providedIn: 'root' })
export class FocusApi {
  private readonly http = inject(HttpClient);

  weeks(): Promise<FocusWeeks> {
    return firstValueFrom(this.http.get<FocusWeeks>('/api/focus-weeks'));
  }
}
