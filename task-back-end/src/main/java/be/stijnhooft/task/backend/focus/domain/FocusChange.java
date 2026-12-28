package be.stijnhooft.task.backend.focus.domain;

import be.stijnhooft.task.backend.focus.exception.InvalidFocusChangeException;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/// What the user did to a block. It sets the status, the day and time, or both. Or it undoes another
/// change.
///
/// @param id       comes from the client, so a change that is sent twice is still one change
/// @param dateTime the client's clock, which orders the changes of a block
/// @param reason   why the block is not done. Optional, and only with that status
/// @param day      where the block moves to, together with `start`
/// @param voids    the change this one undoes
public record FocusChange(
        UUID id,
        UUID blockId,
        Instant dateTime,
        @Nullable BlockStatus status,
        @Nullable NotDoneReason reason,
        @Nullable LocalDate day,
        @Nullable LocalTime start,
        @Nullable UUID voids) {

    public FocusChange {
        if ((day == null) != (start == null)) {
            throw new InvalidFocusChangeException("Focus change " + id + " must set both a day and a time, or neither.");
        }
        if (reason != null && status != BlockStatus.NOT_DONE) {
            throw new InvalidFocusChangeException("Focus change " + id + " may have a reason only when it is not done.");
        }
        if ((status != null || day != null) == (voids != null)) {
            throw new InvalidFocusChangeException(
                    "Focus change " + id + " must either set something or void another change.");
        }
    }
}
