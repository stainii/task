package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.DayOff;
import be.stijnhooft.task.backend.focus.exception.InvalidDayOffException;
import be.stijnhooft.task.backend.focus.repository.DayOffRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;

@Service
@RequiredArgsConstructor
public class DayOffService {

    private final DayOffRepository dayOffRepository;
    private final Clock clock;

    /// Turns a day off. It changes no block. A day that is off already stays off since the first time.
    ///
    /// @throws InvalidDayOffException when the day is not in this week or the next
    @Transactional
    public void turnOff(DayOff dayOff) {
        if (!PlannedWeeks.on(LocalDate.now(clock)).contains(dayOff.day())) {
            throw new InvalidDayOffException(dayOff.day());
        }
        dayOffRepository.addIfNew(dayOff);
    }

    /// Turns a day on again. A day that is on already stays on.
    @Transactional
    public void turnOn(LocalDate day) {
        dayOffRepository.delete(day);
    }
}
