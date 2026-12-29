import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { FreeMoment } from '../domain/free-moments';
import { momentLabel } from './wording';

/** The free moments that a block may move to, one tap each. */
@Component({
  selector: 'app-moment-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="moments">
      @for (moment of moments(); track moment.day + moment.start) {
        <li>
          <button type="button" [class.first]="$first && markFirst()" (click)="picked.emit(moment)">
            <span>{{ label(moment) }}</span>
            @if ($first && markFirst()) {
              <span class="hint">first free moment</span>
            }
            @if (moment.costsFreeTime) {
              <span class="hint">costs free time</span>
            }
          </button>
        </li>
      }
    </ul>
  `,
  styleUrls: ['./act-button.css', './moment-list.css'],
})
export class MomentList {
  readonly moments = input.required<readonly FreeMoment[]>();

  /** Whether the first one stands out, because the block needs a new moment. */
  readonly markFirst = input(false);

  readonly picked = output<FreeMoment>();

  protected label({ day, start }: FreeMoment): string {
    return momentLabel(day, start);
  }
}
