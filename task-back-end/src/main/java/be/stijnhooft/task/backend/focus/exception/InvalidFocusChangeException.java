package be.stijnhooft.task.backend.focus.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

@ResponseStatus(value = HttpStatus.BAD_REQUEST, reason = "Focus change is invalid")
public class InvalidFocusChangeException extends RuntimeException {
    public InvalidFocusChangeException(String message) {
        super(message);
    }
}
