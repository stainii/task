import { ChangeDetectionStrategy, Component, output } from '@angular/core';

import { NotDoneReason } from '../domain/focus-changes';
import { REASON_LABELS } from './wording';

/** One tap says that a block will not be done, and why. The reason is optional. */
@Component({
  selector: 'app-not-done-reasons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (reason of reasons; track reason[0]) {
      <button type="button" (click)="skipped.emit(reason[0])">{{ reason[1] }}</button>
    }
    <button type="button" (click)="skipped.emit(null)">No reason</button>
  `,
  styleUrls: ['./act-button.css', './not-done-reasons.css'],
})
export class NotDoneReasons {
  /** Null when no reason was given. */
  readonly skipped = output<NotDoneReason | null>();

  protected readonly reasons = Object.entries(REASON_LABELS) as readonly [NotDoneReason, string][];
}
