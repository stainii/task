package be.stijnhooft.task.backend.focus.domain;

import be.stijnhooft.task.backend.focus.exception.InvalidFocusChangeException;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.util.UUID;

/// What the user did to a block. It sets the status, or it undoes another change.
///
/// @param id       comes from the client, so a change that is sent twice is still one change
/// @param dateTime the client's clock, which orders the changes of a block
/// @param voids    the change this one undoes
public record FocusChange(
        UUID id,
        UUID blockId,
        Instant dateTime,
        @Nullable BlockStatus status,
        @Nullable UUID voids) {

    public FocusChange {
        if ((status == null) == (voids == null)) {
            throw new InvalidFocusChangeException(
                    "Focus change " + id + " must either set a status or void another change.");
        }
    }
}
