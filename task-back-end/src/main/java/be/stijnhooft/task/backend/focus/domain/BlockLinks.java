package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;
import org.springframework.data.relational.core.mapping.Column;

import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/// What the blocks of a definition may do for others. It is data of the base week, and no rule in code names a
/// topic or a block.
///
/// The ids are of topics and definitions, never of dated blocks.
///
/// @param countsFor   another topic. A block that is done may replace the first open block of that topic
/// @param standsInFor the definitions whose blocks it may replace
/// @param swapsWith   the other one of a pair that may swap their topics for a week
public record BlockLinks(
        @Column("counts_for_topic_id") @Nullable UUID countsFor,
        Set<UUID> standsInFor,
        @Column("swaps_with_id") @Nullable UUID swapsWith) {

    public static final BlockLinks NONE = new BlockLinks(null, Set.of(), null);

    public BlockLinks {
        standsInFor = Set.copyOf(standsInFor);
    }

    /// Without the links to a topic or a definition that is gone.
    public BlockLinks among(Set<UUID> topicIds, Set<UUID> definitionIds) {
        return new BlockLinks(
                countsFor != null && topicIds.contains(countsFor) ? countsFor : null,
                standsInFor.stream().filter(definitionIds::contains).collect(Collectors.toSet()),
                swapsWith != null && definitionIds.contains(swapsWith) ? swapsWith : null);
    }
}
