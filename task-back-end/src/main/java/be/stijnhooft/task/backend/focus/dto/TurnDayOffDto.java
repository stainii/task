package be.stijnhooft.task.backend.focus.dto;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;

/// @param since the moment of the tap, by the client's clock
public record TurnDayOffDto(@NotNull Instant since) {
}
