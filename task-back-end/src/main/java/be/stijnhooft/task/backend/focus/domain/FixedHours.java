package be.stijnhooft.task.backend.focus.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.UUID;

/// Time in the base week that is already taken, such as work.
@Table("focus_fixed_hours")
public record FixedHours(
        @Id UUID id,
        DayOfWeek weekday,
        LocalTime fromTime,
        LocalTime toTime,
        String name,
        @Version long version) {
}
