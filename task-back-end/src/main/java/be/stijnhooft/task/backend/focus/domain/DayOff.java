package be.stijnhooft.task.backend.focus.domain;

import java.time.Instant;
import java.time.LocalDate;

/// A day on which Focus asks nothing. [BlockNow] says which blocks it hides.
///
/// @param since when it was turned off, by the client's clock, like the `dateTime` of a [FocusChange]
public record DayOff(LocalDate day, Instant since) {
}
