package be.stijnhooft.task.backend.focus.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.stream.Stream;

/// This week and next week: what the server plans, and what a client holds. A week starts on Monday.
///
/// @param monday the first day of this week
public record PlannedWeeks(LocalDate monday) {

    static PlannedWeeks on(LocalDate today) {
        return new PlannedWeeks(today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)));
    }

    Stream<LocalDate> mondays() {
        return Stream.of(monday, monday.plusWeeks(1));
    }

    LocalDate lastDay() {
        return monday.plusWeeks(2).minusDays(1);
    }

    boolean contains(LocalDate day) {
        return !day.isBefore(monday) && !day.isAfter(lastDay());
    }
}
