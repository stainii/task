package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.DayOff;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

/// Plain SQL, for the reason `FocusBlockRepository` gives.
@Repository
@RequiredArgsConstructor
public class DayOffRepository {

    private final JdbcClient jdbcClient;

    public List<DayOff> findByDayBetween(LocalDate first, LocalDate last) {
        return jdbcClient.sql("SELECT * FROM focus_day_off WHERE day BETWEEN :first AND :last ORDER BY day")
                .param("first", first)
                .param("last", last)
                .query((row, _) -> new DayOff(
                        row.getObject("day", LocalDate.class),
                        row.getObject("since", OffsetDateTime.class).toInstant()))
                .list();
    }

    /// Adds the day, unless it is off already. Then it keeps the moment it was turned off at.
    public void addIfNew(DayOff dayOff) {
        jdbcClient.sql("INSERT INTO focus_day_off (day, since) VALUES (:day, :since) ON CONFLICT (day) DO NOTHING")
                .param("day", dayOff.day())
                // The driver takes no Instant.
                .param("since", dayOff.since().atOffset(ZoneOffset.UTC))
                .update();
    }

    public void delete(LocalDate day) {
        jdbcClient.sql("DELETE FROM focus_day_off WHERE day = :day").param("day", day).update();
    }
}
