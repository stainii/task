package be.stijnhooft.task.backend.focus.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

@ResponseStatus(value = HttpStatus.CONFLICT, reason = "The base week was changed in the meantime")
public class StaleBaseWeekException extends RuntimeException {
    public StaleBaseWeekException() {
        super("The edit started from an older base week.");
    }
}
