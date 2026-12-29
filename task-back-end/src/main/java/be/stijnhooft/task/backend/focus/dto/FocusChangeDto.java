package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.domain.NotDoneReason;
import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/// A focus change on the wire, in both directions.
public record FocusChangeDto(
        @NotNull UUID id,
        @NotNull UUID blockId,
        @NotNull Instant dateTime,
        @Nullable BlockStatus status,
        @Nullable NotDoneReason reason,
        @Nullable LocalDate day,
        @JsonFormat(pattern = "HH:mm") @Nullable LocalTime start,
        @Nullable UUID replaces,
        @Nullable UUID swapsWith,
        @Nullable UUID voids) {

    public static FocusChangeDto of(FocusChange change) {
        return new FocusChangeDto(change.id(), change.blockId(), change.dateTime(), change.status(),
                change.reason(), change.day(), change.start(), change.replaces(), change.swapsWith(), change.voids());
    }

    public FocusChange toDomain() {
        return new FocusChange(id, blockId, dateTime, status, reason, day, start, replaces, swapsWith, voids);
    }
}
