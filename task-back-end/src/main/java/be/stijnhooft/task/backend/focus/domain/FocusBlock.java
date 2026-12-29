package be.stijnhooft.task.backend.focus.domain;

import be.stijnhooft.task.backend.focus.EveningReview;
import be.stijnhooft.task.backend.focus.exception.InvalidFocusChangeException;
import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Optional;
import java.util.UUID;

/// One dated block, as the server planned it. Its times are local times, not instants.
public record FocusBlock(
        UUID id,
        UUID definitionId,
        UUID topicId,
        LocalDate day,
        int minutes,
        @Nullable LocalTime startTime,
        @Nullable String label,
        @Nullable LocalTime reminderTime) {

    private static final int MINUTES_PER_DAY = 24 * 60;

    /// This moment, for the topic of the other block.
    FocusBlock withTopicOf(FocusBlock other) {
        return new FocusBlock(id, other.definitionId, other.topicId, day, minutes, startTime, label, reminderTime);
    }

    /// A block without a start time has no moment to start at. So it counts as started when its day is over.
    public boolean hasStartedAt(LocalDateTime now) {
        var today = now.toLocalDate();
        return day.isBefore(today)
                || day.equals(today) && startTime != null && !startTime.isAfter(now.toLocalTime());
    }

    /// The new time of a block that was moved, else its start time or its reminder time.
    /// Empty when it has no time, or when it is no longer open.
    public Optional<LocalDateTime> startOrReminder(BlockOutcome outcome) {
        if (outcome.status() != BlockStatus.OPEN) {
            return Optional.empty();
        }
        var movedTo = outcome.day();
        var movedStart = outcome.start();
        if (movedTo != null && movedStart != null) {
            return Optional.of(movedTo.atTime(movedStart));
        }
        return Optional.ofNullable(startTime != null ? startTime : reminderTime).map(day::atTime);
    }

    /// Whether the review of this day asks about this block: it is open, it is on this day, and it is over when the
    /// review starts. A block with only a label has no end before its day is over, so it is not asked about.
    ///
    /// This rule exists twice: here and in the front-end's `evening-review.ts`. Both sides run
    /// `/focus-fixtures/review/`.
    public boolean isAskedAboutOn(LocalDate evening, BlockOutcome outcome) {
        var hasTime = startTime != null || outcome.start() != null;
        return hasTime && startOrReminder(outcome)
                .filter(start -> start.toLocalDate().equals(evening))
                .filter(start -> endOf(start.toLocalTime()) <= minuteOf(EveningReview.START))
                .isPresent();
    }

    /// Refuses a move past midnight, or out of the week of this block, so that a bad week does not become next
    /// week's debt.
    /// It does not ask whether the moment is free: the user may choose to overlap.
    ///
    /// @throws InvalidFocusChangeException when the change moves this block to where it may not be
    public void checkMove(FocusChange change) {
        var to = change.day();
        var start = change.start();
        if (to == null || start == null) {
            return;
        }
        if (!mondayOf(to).equals(mondayOf(day))) {
            throw new InvalidFocusChangeException("Focus change " + change.id() + " moves its block to another week.");
        }
        if (endOf(start) > MINUTES_PER_DAY) {
            throw new InvalidFocusChangeException("Focus change " + change.id() + " moves its block past midnight.");
        }
    }

    /// Refuses a change that names this block and another one, unless they are two blocks of one week.
    ///
    /// @throws InvalidFocusChangeException when they are not
    public void checkOther(FocusChange change, FocusBlock other) {
        if (other.id.equals(id) || !mondayOf(other.day).equals(mondayOf(day))) {
            throw new InvalidFocusChangeException(
                    "Focus change " + change.id() + " must name another block of the same week.");
        }
    }

    /// In minutes, so that a block which ends at midnight ends after it started.
    private int endOf(LocalTime start) {
        return minuteOf(start) + minutes;
    }

    private static int minuteOf(LocalTime time) {
        return time.toSecondOfDay() / 60;
    }

    static LocalDate mondayOf(LocalDate date) {
        return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }
}
