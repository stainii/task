package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.UUID;

/// A moment in the base week that a block may move to. The client works out whether it is free.
///
/// @param topicId          the only topic it is for. Null when it is for every topic
/// @param maxMinutes       the longest block that may go there. Null when any may
/// @param costsFreeTime    whether the app says that it costs free time
/// @param duringFixedHours whether fixed hours do not make it taken, such as sport in a lunch break
@Table("focus_allowed_moment")
public record AllowedMoment(
        @Id UUID id,
        DayOfWeek weekday,
        LocalTime startTime,
        @Nullable UUID topicId,
        @Nullable Integer maxMinutes,
        boolean costsFreeTime,
        boolean duringFixedHours,
        @Version long version) {
}
