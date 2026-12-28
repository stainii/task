package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

import java.time.LocalDate;
import java.time.LocalTime;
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
}
