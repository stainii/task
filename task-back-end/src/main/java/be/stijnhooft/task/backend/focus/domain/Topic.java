package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.MappedCollection;
import org.springframework.data.relational.core.mapping.Table;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/// Something you want to give time to, with the blocks it gets in the base week.
///
/// @param priority  1 is the most important
/// @param active    a paused topic keeps its blocks, but gets no new ones
/// @param removed   a removed topic is hidden. It is kept for the blocks it had, and it is never active
/// @param context   set only when the topic shows the tasks of one context
/// @param givesWay  whether its blocks may be cleared for a task that is due today
/// @param ideas     what to do in a block. A block shows one of them
@Table("focus_topic")
public record Topic(
        @Id UUID id,
        String name,
        int priority,
        boolean active,
        boolean removed,
        WhenMissed whenMissed,
        Shows shows,
        @Nullable String context,
        boolean givesWay,
        List<String> ideas,
        @MappedCollection(idColumn = "topic_id") Set<BlockDefinition> blockDefinitions,
        @Version long version) {

    public Topic {
        ideas = List.copyOf(ideas);
        blockDefinitions = Set.copyOf(blockDefinitions);
    }

    /// Hidden, and without a base week. The blocks it had stay.
    public Topic remove() {
        return new Topic(id, name, priority, false, true, whenMissed, shows, context, givesWay, ideas,
                Set.of(), version);
    }

    public Topic withVersion(long version) {
        return new Topic(id, name, priority, active, removed, whenMissed, shows, context, givesWay, ideas,
                blockDefinitions, version);
    }

    public Topic withBlockDefinitions(Set<BlockDefinition> blockDefinitions) {
        return new Topic(id, name, priority, active, removed, whenMissed, shows, context, givesWay, ideas,
                blockDefinitions, version);
    }

    /// The blocks this topic gets in the week that starts on the given Monday.
    public List<FocusBlock> blocksInWeekOf(LocalDate monday) {
        if (!active) {
            return List.of();
        }
        return blockDefinitions.stream()
                .map(definition -> definition.blockInWeekOf(monday, id))
                .toList();
    }
}
