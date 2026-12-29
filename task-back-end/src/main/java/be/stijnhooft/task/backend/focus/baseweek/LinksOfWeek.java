package be.stijnhooft.task.backend.focus.baseweek;

import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.Topic;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/// Finds the topics and blocks that a links file names in the base week.
///
/// A refusal names a place in the file and never its content, because it ends up in a log.
class LinksOfWeek {

    private final List<Topic> topics;

    /// @param topics the ones that are not removed
    LinksOfWeek(List<Topic> topics) {
        this.topics = topics;
    }

    /// The links of every block that the file names, by the id of its definition.
    Map<UUID, BlockLinks> from(BaseWeekLinksFile file) {
        var links = new HashMap<UUID, BlockLinks>();
        var partners = new HashMap<UUID, UUID>();
        for (var index = 0; index < file.links().size(); index++) {
            var entry = file.links().get(index);
            var place = "links[" + index + "].";
            var block = idOf(entry.block(), place + "block");
            var own = new BlockLinks(
                    entry.countsFor() == null ? null
                            : topicOf(entry.countsFor(), entry.block().topic(), place + "countsFor"),
                    standInsOf(entry, block, place + "standsInFor"),
                    null);
            check(links.put(block, own) == null, place + "block");
            if (entry.swapsWith() != null) {
                pair(partners, block, idOf(entry.swapsWith(), place + "swapsWith"), place + "swapsWith");
            }
        }
        partners.forEach((block, partner) -> links.merge(block, new BlockLinks(null, Set.of(), partner),
                (own, swap) -> new BlockLinks(own.countsFor(), own.standsInFor(), swap.swapsWith())));
        return links;
    }

    private Set<UUID> standInsOf(BaseWeekLinksFile.LinkEntry entry, UUID block, String place) {
        var others = entry.standIns().stream().map(other -> idOf(other, place)).collect(Collectors.toSet());
        check(!others.contains(block), place);
        return others;
    }

    /// Both may say it, but a block is in one pair at most.
    private static void pair(Map<UUID, UUID> partners, UUID one, UUID other, String place) {
        check(!one.equals(other), place);
        check(other.equals(partners.getOrDefault(one, other)), place);
        check(one.equals(partners.getOrDefault(other, one)), place);
        partners.put(one, other);
        partners.put(other, one);
    }

    private UUID topicOf(String name, String own, String place) {
        check(!name.equals(own), place);
        return topics.stream()
                .filter(topic -> topic.name().equals(name))
                .map(Topic::id)
                .findFirst()
                .orElseThrow(() -> refused(place));
    }

    private UUID idOf(BaseWeekLinksFile.BlockEntry entry, String place) {
        var found = topics.stream()
                .filter(topic -> topic.name().equals(entry.topic()))
                .flatMap(topic -> topic.blockDefinitions().stream())
                .filter(definition -> definition.weekday() == entry.weekday()
                        && Objects.equals(definition.startTime(), entry.start())
                        && Objects.equals(definition.label(), entry.label()))
                .map(BlockDefinition::id)
                .toList();
        // Two blocks of a topic may have the same moment, and then the file does not say which one it means.
        check(found.size() == 1, place);
        return found.getFirst();
    }

    private static void check(boolean usable, String place) {
        if (!usable) {
            throw refused(place);
        }
    }

    private static IllegalArgumentException refused(String place) {
        return new IllegalArgumentException("The links are not usable. Look at " + place + ". Nothing was changed.");
    }
}
