package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/// A block as it is now. A change to one block may say something about another one, so this looks at all blocks of
/// a week together. [BlockOutcome] looks at one.
///
/// The rules in [#of] exist twice: here and in the front-end's `focus.ts`. Every rule has a file in
/// `/focus-fixtures/together/`, which both sides run.
///
/// @param block with the topic and the definition it has after a swap
public record BlockNow(FocusBlock block, BlockOutcome outcome) {

    /// @param planned whole weeks, because a change only names a block of the same week
    /// @param changes all changes to these blocks, in whatever order they arrived
    public static List<BlockNow> of(List<FocusBlock> planned, List<FocusChange> changes) {
        var counting = BlockOutcome.thatCount(changes);
        var changesOf = counting.stream().collect(Collectors.groupingBy(FocusChange::blockId));
        var outcomes = planned.stream().collect(Collectors.toMap(
                FocusBlock::id, block -> BlockOutcome.after(changesOf.getOrDefault(block.id(), List.of()))));
        var replaced = outcomes.values().stream()
                .map(BlockOutcome::replaces)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        var partners = partnersAmong(planned, counting);
        return planned.stream()
                .map(block -> {
                    var partner = partners.get(block.id());
                    var outcome = Objects.requireNonNull(outcomes.get(block.id()));
                    return new BlockNow(
                            partner == null ? block : block.withTopicOf(partner),
                            replaced.contains(block.id()) ? outcome.replaced() : outcome);
                })
                .toList();
    }

    /// The blocks that a change that counts says something about.
    public static Set<UUID> touchedBy(List<FocusChange> changes) {
        return BlockOutcome.thatCount(changes).stream()
                .flatMap(change -> Stream.of(change.blockId(), change.replaces(), change.swapsWith()))
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    /// See [FocusBlock#startOrReminder].
    public Optional<LocalDateTime> start() {
        return block.startOrReminder(outcome);
    }

    /// With whom each block swapped its topic. A block is in one swap at most, and the newest one wins.
    private static Map<UUID, FocusBlock> partnersAmong(List<FocusBlock> planned, List<FocusChange> newestFirst) {
        var blocks = planned.stream().collect(Collectors.toMap(FocusBlock::id, Function.identity()));
        var partners = new HashMap<UUID, FocusBlock>();
        for (var change : newestFirst) {
            var one = blocks.get(change.blockId());
            @Nullable FocusBlock other = change.swapsWith() == null ? null : blocks.get(change.swapsWith());
            if (one != null && other != null && !partners.containsKey(one.id()) && !partners.containsKey(other.id())) {
                partners.put(one.id(), other);
                partners.put(other.id(), one);
            }
        }
        return partners;
    }
}
