package be.stijnhooft.task.backend.focus.domain;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/// The week as the user means it to be. It repeats until they change it.
///
/// @param topics without the removed ones
public record BaseWeek(List<Topic> topics, List<FixedHours> fixedHours, List<AllowedMoment> allowedMoments) {

    /// Another value for every other base week. An edit replaces the whole of it, so an edit that started from
    /// an older one would undo what another device did.
    public UUID revision() {
        var parts = Stream.of(
                        // Not the whole topic: its set has no fixed order. Its version goes up with every save.
                        topics.stream().map(topic -> topic.id() + "/" + topic.version()),
                        fixedHours.stream().map(FixedHours::toString),
                        allowedMoments.stream().map(AllowedMoment::toString))
                .flatMap(part -> part)
                .sorted()
                .collect(Collectors.joining("\n"));
        return UUID.nameUUIDFromBytes(parts.getBytes(StandardCharsets.UTF_8));
    }
}
