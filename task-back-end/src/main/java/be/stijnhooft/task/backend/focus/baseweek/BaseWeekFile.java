package be.stijnhooft.task.backend.focus.baseweek;

import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;
import be.stijnhooft.task.backend.focus.dto.BaseWeekRules;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.Objects;

/// The file with the first base week. `task-back-end/base-week.example.json` shows its shape.
///
/// The constraints name a place in the file and never its content: the file is the owner's data, and
/// the message ends up in a log.
///
/// @param topics         highest priority first
/// @param allowedMoments where a block may move to. `topic` is the name of a topic in this file
record BaseWeekFile(
        @NotEmpty List<@NotNull @Valid TopicEntry> topics,
        @NotNull List<@NotNull @Valid FixedHoursEntry> fixedHours,
        @NotNull List<@NotNull @Valid AllowedMomentEntry> allowedMoments) implements BaseWeekRules {

    @AssertTrue(message = "may name only a topic of this file")
    boolean isEveryMomentForAKnownTopic() {
        return topics == null || allowedMoments == null || allowedMoments.stream()
                .filter(moment -> moment != null && moment.topic() != null)
                .allMatch(moment -> topics.stream()
                        .anyMatch(topic -> topic != null && Objects.equals(topic.name(), moment.topic())));
    }

    record TopicEntry(
            @NotBlank String name,
            @NotNull WhenMissed whenMissed,
            @NotNull Shows shows,
            @Nullable String context,
            @NotNull Boolean givesWay,
            @NotNull List<@NotNull @Valid BlockEntry> blocks) implements OfTopic {
    }

    record BlockEntry(
            @NotNull DayOfWeek weekday,
            @NotNull @Positive Integer minutes,
            @Nullable LocalTime start,
            @Nullable String label,
            @Nullable LocalTime reminder) implements OfBlock {
    }

    record FixedHoursEntry(
            @NotNull DayOfWeek weekday,
            @NotNull LocalTime from,
            @NotNull LocalTime to,
            @NotBlank String name) implements OfFixedHours {
    }

    record AllowedMomentEntry(
            @NotNull DayOfWeek weekday,
            @NotNull LocalTime start,
            @Nullable String topic,
            @Nullable @Positive Integer maxMinutes,
            @Nullable Boolean costsFreeTime,
            @Nullable Boolean duringFixedHours) {
    }
}
