import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { IsoDate } from '../../domain/dates';

export interface DayButton {
  readonly day: IsoDate;
  /** `Wed`. */
  readonly name: string;
  readonly date: number;
  readonly today: boolean;
  readonly picked: boolean;
  readonly off: boolean;
}

/** The days of this week, with those of next week one swipe away. */
@Component({
  selector: 'app-day-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="days" role="group" aria-label="Days of this week and next week">
      @for (button of days(); track button.day) {
        <button
          type="button"
          [class.today]="button.today"
          [class.off]="button.off"
          [attr.aria-current]="button.today ? 'date' : null"
          [attr.aria-pressed]="button.picked"
          (click)="picked.emit(button.day)"
        >
          <span>{{ button.name }}</span>
          @if (button.off) {
            <span class="visually-hidden">{{ button.date }}, day</span>
          }
          <span class="date">{{ button.off ? 'off' : button.date }}</span>
        </button>
      }
    </div>
    <p>Swipe the days for next week.</p>
  `,
  styleUrl: './day-buttons.css',
})
export class DayButtons {
  readonly days = input.required<readonly DayButton[]>();
  readonly picked = output<IsoDate>();
}
