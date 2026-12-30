package be.stijnhooft.task.backend.focus.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

import java.time.LocalDate;

/// Only a day of this week or the next can be turned off.
@ResponseStatus(value = HttpStatus.BAD_REQUEST, reason = "Day cannot be turned off")
public class InvalidDayOffException extends RuntimeException {

    public InvalidDayOffException(LocalDate day) {
        super(day + " is not in this week or the next, so it cannot be turned off.");
    }
}
