package be.stijnhooft.task.backend.focus.baseweek;

import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;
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
import java.util.stream.Stream;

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
        @NotNull List<@NotNull @Valid AllowedMomentEntry> allowedMoments) {

    @AssertTrue(message = "at most one topic may show the rest")
    boolean isOneTopicForTheRest() {
        return topics == null
                || topics.stream().filter(topic -> topic != null && topic.shows() == Shows.REST).count() <= 1;
    }

    @AssertTrue(message = "must have different names")
    boolean isEachTopicNamedOnce() {
        return topics == null || topicNames().distinct().count() == topicNames().count();
    }

    @AssertTrue(message = "may name only a topic of this file")
    boolean isEveryMomentForAKnownTopic() {
        return topics == null || allowedMoments == null || allowedMoments.stream()
                .filter(moment -> moment != null && moment.topic() != null)
                .allMatch(moment -> topicNames().anyMatch(name -> name.equals(moment.topic())));
    }

    private Stream<String> topicNames() {
        return topics.stream().filter(topic -> topic != null && topic.name() != null).map(TopicEntry::name);
    }

    record TopicEntry(
            @NotBlank String name,
            @NotNull WhenMissed whenMissed,
            @NotNull Shows shows,
            @Nullable String context,
            @NotNull Boolean givesWay,
            @NotNull List<@NotNull @Valid BlockEntry> blocks) {

        @AssertTrue(message = "needs a context when it shows CONTEXT, and only then")
        boolean isContextWhereItBelongs() {
            return shows == Shows.CONTEXT ? context != null && !context.isBlank() : context == null;
        }
    }

    record BlockEntry(
            @NotNull DayOfWeek weekday,
            @NotNull @Positive Integer minutes,
            @Nullable LocalTime start,
            @Nullable String label,
            @Nullable LocalTime reminder) {

        @AssertTrue(message = "needs either a start or a label")
        boolean isEitherStartOrLabel() {
            return (start == null) == (label != null && !label.isBlank());
        }

        @AssertTrue(message = "may have a reminder only with a label")
        boolean isReminderOnlyWithLabel() {
            return reminder == null || label != null;
        }

        @AssertTrue(message = "must end on the day it starts")
        boolean isWithinOneDay() {
            return start == null || minutes == null || start.toSecondOfDay() / 60 + minutes <= 24 * 60;
        }
    }

    record FixedHoursEntry(
            @NotNull DayOfWeek weekday,
            @NotNull LocalTime from,
            @NotNull LocalTime to,
            @NotBlank String name) {

        @AssertTrue(message = "must end after they start")
        boolean isInOrder() {
            return from == null || to == null || to.isAfter(from);
        }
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
