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
import java.util.Optional;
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
        @NotNull List<@NotNull @Valid AllowedMomentEntry> allowedMoments) implements BaseWeekRules {

    @AssertTrue(message = "may name only a topic of this file")
    boolean isEveryMomentForAKnownTopic() {
        return topics == null || allowedMoments == null || allowedMoments.stream()
                .filter(moment -> moment != null && moment.topic() != null)
                .allMatch(moment -> topics.stream()
                        .anyMatch(topic -> topic != null && Objects.equals(topic.name(), moment.topic())));
    }

    @AssertTrue(message = "must have different names")
    boolean isEachBlockNamedOnce() {
        var names = blocks().map(BlockEntry::name).filter(Objects::nonNull).toList();
        return names.stream().distinct().count() == names.size();
    }

    @AssertTrue(message = "may name only another topic or another block of this file")
    boolean isEveryLinkToAnotherOne() {
        return topics == null || topics.stream()
                .filter(topic -> topic != null && topic.blocks() != null)
                .allMatch(topic -> topic.blocks().stream().filter(Objects::nonNull).allMatch(block ->
                        (block.countsFor() == null || isAnotherTopic(topic, block.countsFor()))
                                && Stream.concat(block.namesOfStandIns(), Stream.ofNullable(block.swapsWith()))
                                .allMatch(name -> !name.equals(block.name()) && blockNamed(name).isPresent())));
    }

    @AssertTrue(message = "must name each other when they swap")
    boolean isEveryPairMutual() {
        return blocks()
                .filter(block -> block.swapsWith() != null)
                .allMatch(block -> blockNamed(block.swapsWith())
                        .filter(other -> other.swapsWith() != null && other.swapsWith().equals(block.name()))
                        .isPresent());
    }

    private boolean isAnotherTopic(TopicEntry own, String name) {
        return !name.equals(own.name())
                && topics.stream().anyMatch(topic -> topic != null && name.equals(topic.name()));
    }

    private Optional<BlockEntry> blockNamed(@Nullable String name) {
        return blocks().filter(block -> name != null && name.equals(block.name())).findFirst();
    }

    private Stream<BlockEntry> blocks() {
        return topics == null ? Stream.empty() : topics.stream()
                .filter(topic -> topic != null && topic.blocks() != null)
                .flatMap(topic -> topic.blocks().stream())
                .filter(Objects::nonNull);
    }

    record TopicEntry(
            @NotBlank String name,
            @NotNull WhenMissed whenMissed,
            @NotNull Shows shows,
            @Nullable String context,
            @NotNull Boolean givesWay,
            @NotNull List<@NotNull @Valid BlockEntry> blocks) implements OfTopic {
    }

    /// @param name        only for the links of other blocks. It is not stored
    /// @param countsFor   the name of another topic
    /// @param standsInFor the names of the blocks it may replace
    /// @param swapsWith   the name of the other block of the pair, which names this one
    record BlockEntry(
            @NotNull DayOfWeek weekday,
            @NotNull @Positive Integer minutes,
            @Nullable LocalTime start,
            @Nullable String label,
            @Nullable LocalTime reminder,
            @Nullable String name,
            @Nullable String countsFor,
            @Nullable List<@NotNull String> standsInFor,
            @Nullable String swapsWith) implements OfBlock {

        Stream<String> namesOfStandIns() {
            return standsInFor == null ? Stream.empty() : standsInFor.stream().filter(Objects::nonNull);
        }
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
