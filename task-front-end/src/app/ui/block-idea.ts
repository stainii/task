import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  input,
  signal,
} from '@angular/core';

import { daysUntil } from '../domain/dates';
import { BlockNow, weekdayIndex } from '../domain/focus';

/**
 * How often another idea was asked for, by the id of the block. It is shared, so the sheet shows the same idea as
 * the card under it. Nothing stores it.
 */
@Injectable({ providedIn: 'root' })
class SkippedIdeas {
  private readonly counts = signal<Readonly<Record<string, number>>>({});

  of(blockId: string): number {
    return this.counts()[blockId] ?? 0;
  }

  skip(blockId: string): void {
    this.counts.update((counts) => ({ ...counts, [blockId]: (counts[blockId] ?? 0) + 1 }));
  }
}

/** One idea of the topic for this block, with a button for another. Nothing when the topic has none. */
@Component({
  selector: 'app-block-idea',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (idea(); as idea) {
      <p><span class="label">Idea:</span> {{ idea }}</p>
      @if (target().topic.ideas.length > 1) {
        <button type="button" (click)="another()">Another idea</button>
      }
    }
  `,
  styleUrls: ['./act-button.css', './block-idea.css'],
})
export class BlockIdea {
  private readonly skipped = inject(SkippedIdeas);

  readonly target = input.required<BlockNow>();

  protected readonly idea = computed(() => {
    const { block, topic } = this.target();
    if (topic.ideas.length === 0) {
      return null;
    }
    // A block starts one idea further than in the week before, whatever the number of ideas.
    const weekday = weekdayIndex(block.day);
    const week = Math.floor(daysUntil('2024-01-01', block.day) / 7);
    return topic.ideas[(week + weekday + this.skipped.of(block.id)) % topic.ideas.length];
  });

  protected another(): void {
    this.skipped.skip(this.target().block.id);
  }
}
