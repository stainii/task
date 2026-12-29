package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.AllowedMoment;
import be.stijnhooft.task.backend.focus.domain.BaseWeek;
import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.FixedHours;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/// An edited base week. It replaces the whole of the one before it.
///
/// @param revision the base week this edit started from, as `FocusWeeksDto` gave it
/// @param topics   highest priority first. A topic that is not here is removed
public record BaseWeekDto(
        @NotNull UUID revision,
        @NotNull List<@NotNull @Valid TopicDto> topics,
        @NotNull List<@NotNull @Valid FixedHoursDto> fixedHours,
        @NotNull List<@NotNull @Valid AllowedMomentDto> allowedMoments) implements BaseWeekRules {

    static final String HOUR_AND_MINUTE = "HH:mm";

    @JsonIgnore
    @AssertTrue(message = "may name only a topic of this week")
    public boolean isEveryMomentForAKnownTopic() {
        return topics == null || allowedMoments == null || allowedMoments.stream()
                .filter(moment -> moment != null && moment.topicId() != null)
                .allMatch(moment -> topics.stream()
                        .anyMatch(topic -> topic != null && Objects.equals(topic.id(), moment.topicId())));
    }

    public BaseWeek toDomain() {
        return new BaseWeek(
                IntStream.range(0, topics.size()).mapToObj(index -> topics.get(index).toDomain(index + 1)).toList(),
                fixedHours.stream().map(FixedHoursDto::toDomain).toList(),
                allowedMoments.stream().map(AllowedMomentDto::toDomain).toList());
    }

    /// @param removed     only the server sets it. An edit removes a topic by leaving it out
    /// @param definitions its blocks in the base week
    /// @param ideas       what to do in a block. A block shows one of them
    public record TopicDto(
            @NotNull UUID id,
            @NotBlank String name,
            boolean active,
            boolean removed,
            @NotNull WhenMissed whenMissed,
            @NotNull Shows shows,
            @Nullable String context,
            boolean givesWay,
            @NotNull List<@NotBlank String> ideas,
            @NotNull List<@NotNull @Valid BlockDefinitionDto> definitions) implements BaseWeekRules.OfTopic {

        public static TopicDto of(Topic topic) {
            return new TopicDto(topic.id(), topic.name(), topic.active(), topic.removed(), topic.whenMissed(),
                    topic.shows(), topic.context(), topic.givesWay(), topic.ideas(),
                    topic.blockDefinitions().stream()
                            // A set has no order of its own, and the answer should not differ between two fetches.
                            .sorted(Comparator.comparing(BlockDefinition::id))
                            .map(BlockDefinitionDto::of)
                            .toList());
        }

        Topic toDomain(int priority) {
            return new Topic(id, name, priority, active, false, whenMissed, shows, context, givesWay, ideas,
                    definitions.stream().map(BlockDefinitionDto::toDomain).collect(Collectors.toSet()), 0);
        }
    }

    /// @param links read-only. The server keeps the links it has, whatever an edit says about them
    public record BlockDefinitionDto(
            @NotNull UUID id,
            @NotNull DayOfWeek weekday,
            @NotNull @Positive Integer minutes,
            @JsonFormat(pattern = HOUR_AND_MINUTE) @Nullable LocalTime start,
            @Nullable String label,
            @JsonFormat(pattern = HOUR_AND_MINUTE) @Nullable LocalTime reminder,
            @Nullable BlockLinks links) implements BaseWeekRules.OfBlock {

        static BlockDefinitionDto of(BlockDefinition definition) {
            return new BlockDefinitionDto(definition.id(), definition.weekday(), definition.minutes(),
                    definition.startTime(), definition.label(), definition.reminderTime(),
                    definition.links());
        }

        BlockDefinition toDomain() {
            return new BlockDefinition(id, weekday, minutes, start, label, reminder, BlockLinks.NONE);
        }
    }

    public record FixedHoursDto(
            @NotNull UUID id,
            @NotNull DayOfWeek weekday,
            @NotNull @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime from,
            @NotNull @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime to,
            @NotBlank String name) implements BaseWeekRules.OfFixedHours {

        public static FixedHoursDto of(FixedHours hours) {
            return new FixedHoursDto(hours.id(), hours.weekday(), hours.fromTime(), hours.toTime(), hours.name());
        }

        FixedHours toDomain() {
            return new FixedHours(id, weekday, from, to, name, 0);
        }
    }

    public record AllowedMomentDto(
            @NotNull UUID id,
            @NotNull DayOfWeek weekday,
            @NotNull @JsonFormat(pattern = HOUR_AND_MINUTE) LocalTime start,
            @Nullable UUID topicId,
            @Nullable @Positive Integer maxMinutes,
            boolean costsFreeTime,
            boolean duringFixedHours) {

        public static AllowedMomentDto of(AllowedMoment moment) {
            return new AllowedMomentDto(moment.id(), moment.weekday(), moment.startTime(), moment.topicId(),
                    moment.maxMinutes(), moment.costsFreeTime(), moment.duringFixedHours());
        }

        AllowedMoment toDomain() {
            return new AllowedMoment(id, weekday, start, topicId, maxMinutes, costsFreeTime, duringFixedHours, 0);
        }
    }
}
