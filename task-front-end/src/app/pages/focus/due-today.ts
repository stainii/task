import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Clearing } from '../../domain/due-today';
import { Task } from '../../domain/task';
import { GlyphButton } from '../../ui/glyph-button';
import { blockName, clearingLabel, dueTodayLabel } from '../../ui/wording';

/** The card about the tasks that are due today, while no tasks block is left for them. */
@Component({
  selector: 'app-due-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GlyphButton],
  template: `
    <h2>{{ title() }}</h2>
    <p class="note">No tasks block is left today.</p>

    <ul>
      @for (task of tasks(); track task.id) {
        <li>
          <span class="task">{{ task.name }}</span>
          <app-glyph-button
            verb="complete"
            tone="good"
            [label]="'Complete: ' + task.name"
            (click)="completed.emit(task)"
          />
        </li>
      }
    </ul>

    @if (clearing(); as clearing) {
      <button type="button" class="clear" (click)="cleared.emit(clearing)">
        <span>Clear {{ blockName(clearing.target) }}</span>
        <span class="note">{{ clearingLabel(clearing) }}</span>
      </button>
    }
    <button type="button" class="not-now" (click)="hidden.emit()">Not now</button>
  `,
  styleUrls: ['../../ui/act-button.css', './due-today.css'],
})
export class DueToday {
  readonly tasks = input.required<readonly Task[]>();
  /** The block that may make room. Null when none may. */
  readonly clearing = input.required<Clearing | null>();

  readonly completed = output<Task>();
  readonly cleared = output<Clearing>();
  readonly hidden = output();

  protected readonly title = computed(() => dueTodayLabel(this.tasks().length));
  protected readonly blockName = blockName;
  protected readonly clearingLabel = clearingLabel;
}
