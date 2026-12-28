package be.stijnhooft.task.backend.focus.domain;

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

    /// A block without a start time has no moment to start at. So it counts as started when its day is over.
    public boolean hasStartedAt(LocalDateTime now) {
        var today = now.toLocalDate();
        return day.isBefore(today)
                || day.equals(today) && startTime != null && !startTime.isAfter(now.toLocalTime());
    }

    /// When this block asks for attention: at its new time when it was moved, else at its start or reminder time.
    /// Empty when it has no time, or when it is no longer open.
    public Optional<LocalDateTime> asksForAttentionAt(BlockOutcome outcome) {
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
        if (start.toSecondOfDay() / 60 + minutes > MINUTES_PER_DAY) {
            throw new InvalidFocusChangeException("Focus change " + change.id() + " moves its block past midnight.");
        }
    }

    static LocalDate mondayOf(LocalDate date) {
        return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }
}
