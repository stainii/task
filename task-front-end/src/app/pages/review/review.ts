import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { blocksToReview, eveningToReview } from '../../domain/evening-review';
import { IsoDate } from '../../domain/dates';
import { BlockNow, FocusWeeks, Topic, weekdayIndex } from '../../domain/focus';
import { NotDoneReason } from '../../domain/focus-changes';
import { FreeMoment, freeMoments } from '../../domain/free-moments';
import { LocalStore } from '../../store/local-store';
import { BlockActs } from '../../ui/block-acts';
import { BlockSheets } from '../../ui/block-sheets';
import { focusScreen, topicColour, whyNoWeek } from '../../ui/focus-screen';
import { MomentList } from '../../ui/moment-list';
import { NotDoneReasons } from '../../ui/not-done-reasons';
import { dateLabel, durationLabel, weekdayName } from '../../ui/wording';

/** How many free moments a card shows. The block sheet has all of them. */
const TOP_MOMENTS = 3;

interface Card {
  readonly target: BlockNow;
  /** The first free moments, or null when the topic wants no new moment for a missed block. */
  readonly free: readonly FreeMoment[] | null;
}

/**
 * The review of the evening: a card for each block that was not ticked off
 * ([ADR-0023](../../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * It is a route, because the 21:00 push opens it. It closes when its last card is gone, also when the block
 * sheet or another device handled that one.
 */
@Component({
  selector: 'app-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MomentList, NotDoneReasons],
  templateUrl: './review.html',
  styleUrls: ['../../ui/act-button.css', './review.css'],
})
export class Review {
  private readonly store = inject(LocalStore);
  private readonly acts = inject(BlockActs);
  private readonly sheets = inject(BlockSheets);
  private readonly router = inject(Router);

  /** Undefined until the store has answered. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);

  private readonly screen = focusScreen(async () => {
    this.weeks.set(await this.store.focusWeeks());
  });

  private readonly evening = computed(() =>
    eveningToReview(this.screen.today(), this.screen.minute()),
  );

  protected readonly title = computed(() => {
    const evening = this.evening();
    return evening === null
      ? 'Review'
      : `Review of ${weekdayName(weekdayIndex(evening))} ${dateLabel(evening, this.screen.today())}`;
  });

  protected readonly cards = computed<readonly Card[]>(() => {
    const weeks = this.weeks();
    const evening = this.evening();
    if (!weeks || evening === null) {
      return [];
    }
    return blocksToReview(weeks, evening).map((target) => ({
      target,
      free:
        target.topic.whenMissed === 'LAPSE'
          ? null
          : freeMoments(weeks, target, this.screen.today(), this.screen.minute()).slice(
              0,
              TOP_MOMENTS,
            ),
    }));
  });

  /** Why there is no card, in words. Null when there is one, or when it is not known yet. */
  protected readonly nothing = computed(() => {
    if (this.weeks() === undefined || this.cards().length > 0) {
      return null;
    }
    const nothingLeft =
      this.evening() === null
        ? 'The week of the last review is over. The next one starts at 21:00.'
        : 'Nothing is left to review.';
    return whyNoWeek(this.weeks(), this.screen.today()) ?? nothingLeft;
  });

  constructor() {
    // The evening of the cards that were on screen. When the next evening starts, the cards change without an
    // answer, and then the review stays open.
    let shown: IsoDate | null = null;
    effect(() => {
      const evening = this.evening();
      if (this.cards().length > 0) {
        shown = evening;
      } else if (shown !== null) {
        if (shown === evening) {
          this.close();
        }
        shown = null;
      }
    });
  }

  protected finish(target: BlockNow): Promise<void> {
    return this.screen.once(target.block.id, () => this.acts.finish(target));
  }

  protected move(target: BlockNow, to: FreeMoment): Promise<void> {
    return this.screen.once(target.block.id, () => this.acts.move(target, to));
  }

  protected skip(target: BlockNow, reason: NotDoneReason | null): Promise<void> {
    return this.screen.once(target.block.id, () => this.acts.skip(target, reason));
  }

  protected pickMoment({ block }: BlockNow): void {
    this.sheets.open(block.id);
  }

  /** Replaces the review, so that back does not open it again. */
  protected close(): void {
    void this.router.navigateByUrl('/focus', { replaceUrl: true });
  }

  protected colour(topic: Topic): string {
    return topicColour(topic, this.weeks()?.topics ?? []);
  }

  protected duration(minutes: number): string {
    return durationLabel(minutes);
  }
}
