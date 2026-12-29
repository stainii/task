package be.stijnhooft.task.backend.focus;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/// What `focus` answers about the review of an evening, in the shape of `task`'s `DueTasks`. `notification` asks
/// it once a day ([ADR-0012](../../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
public interface EveningReview {

    /// When the review of a day starts. The front-end's `evening-review.ts` has the same time, and the files in
    /// `/focus-fixtures/review/` keep the two equal.
    LocalTime START = LocalTime.of(21, 0);

    /// The topics of the blocks that the review of this day asks about, in the order of the day. Each topic
    /// once, however many blocks it has.
    List<String> topicsToReviewOn(LocalDate day);
}
