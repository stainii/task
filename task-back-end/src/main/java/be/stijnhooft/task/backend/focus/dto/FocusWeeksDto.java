package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.AllowedMoment;
import be.stijnhooft.task.backend.focus.domain.FixedHours;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;
import com.fasterxml.jackson.annotation.JsonFormat;
import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/// This week and next week, as one answer. The client replaces what it held.
///
/// @param monday the first day of the two weeks, so a client can tell when what it holds is too old
/// @param topics highest priority first
/// @param changes every change to the blocks above. The client applies them, so a block has no status here
public record FocusWeeksDto(
        LocalDate monday,
        List<TopicDto> topics,
        List<FixedHoursDto> fixedHours,
        List<AllowedMomentDto> allowedMoments,
        List<BlockDto> blocks,
        List<FocusChangeDto> changes) {

    private static final String HOUR_AND_MINUTE = "HH:mm";

    public record TopicDto(
            UUID id,
            String name,
            boolean active,
            WhenMissed whenMissed,
            Shows shows,
            @Nullable String context,
            boolean givesWay) {

        public static TopicDto of(Topic topic) {
            return new TopicDto(topic.id(), topic.name(), topic.active(), topic.whenMissed(), topic.shows(),
                    topic.context(), topic.givesWay());
        }
    }

    public record FixedHoursDto(
            UUID id,
            DayOfWeek weekday,
            @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime from,
            @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime to,
            String name) {

        public static FixedHoursDto of(FixedHours hours) {
            return new FixedHoursDto(hours.id(), hours.weekday(), hours.fromTime(), hours.toTime(), hours.name());
        }
    }

    public record AllowedMomentDto(
            UUID id,
            DayOfWeek weekday,
            @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime start,
            @Nullable UUID topicId,
            @Nullable Integer maxMinutes,
            boolean costsFreeTime,
            boolean duringFixedHours) {

        public static AllowedMomentDto of(AllowedMoment moment) {
            return new AllowedMomentDto(moment.id(), moment.weekday(), moment.startTime(), moment.topicId(),
                    moment.maxMinutes(), moment.costsFreeTime(), moment.duringFixedHours());
        }
    }

    public record BlockDto(
            UUID id,
            UUID topicId,
            LocalDate day,
            int minutes,
            @JsonFormat(pattern = HOUR_AND_MINUTE) @Nullable LocalTime start,
            @Nullable String label,
            @JsonFormat(pattern = HOUR_AND_MINUTE) @Nullable LocalTime reminder) {

        public static BlockDto of(FocusBlock block) {
            return new BlockDto(block.id(), block.topicId(), block.day(), block.minutes(), block.startTime(),
                    block.label(), block.reminderTime());
        }
    }
}
