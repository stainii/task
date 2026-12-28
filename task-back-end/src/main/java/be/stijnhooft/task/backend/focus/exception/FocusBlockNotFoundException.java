package be.stijnhooft.task.backend.focus.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

import java.util.UUID;

/// The block was ticked off without a connection, while the base week changed on another device.
@ResponseStatus(value = HttpStatus.NOT_FOUND, reason = "Focus block not found")
public class FocusBlockNotFoundException extends RuntimeException {
    public FocusBlockNotFoundException(UUID id) {
        super("Focus block " + id + " not found.");
    }
}
