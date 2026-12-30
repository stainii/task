package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

import java.time.Instant;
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
/// `/focus-fixtures/together/`, which both sides run. Those about days off are in `/focus-fixtures/days-off/`.
///
/// @param block with the topic and the definition it has after a swap
/// @param hidden whether it is on a day off and asks nothing: no push, and no question in the review
public record BlockNow(FocusBlock block, BlockOutcome outcome, boolean hidden) {

    /// @param planned whole weeks, because a change only names a block of the same week
    /// @param changes all changes to these blocks, in whatever order they arrived
    /// @param daysOff those of the same weeks
    public static List<BlockNow> of(List<FocusBlock> planned, List<FocusChange> changes, List<DayOff> daysOff) {
        var counting = BlockOutcome.thatCount(changes);
        var changesOf = counting.stream().collect(Collectors.groupingBy(FocusChange::blockId));
        var outcomes = planned.stream().collect(Collectors.toMap(
                FocusBlock::id, block -> BlockOutcome.after(changesOf.getOrDefault(block.id(), List.of()))));
        var replaced = outcomes.values().stream()
                .map(BlockOutcome::replaces)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        var partners = partnersAmong(planned, counting);
        var offSince = daysOff.stream().collect(Collectors.toMap(DayOff::day, DayOff::since));
        return planned.stream()
                .map(block -> {
                    var partner = partners.get(block.id());
                    var own = Objects.requireNonNull(outcomes.get(block.id()));
                    var outcome = replaced.contains(block.id()) ? own.replaced() : own;
                    var day = Objects.requireNonNullElse(outcome.day(), block.day());
                    return new BlockNow(
                            partner == null ? block : block.withTopicOf(partner),
                            outcome,
                            isHidden(outcome, offSince.get(day), changesOf.getOrDefault(block.id(), List.of())));
                })
                .toList();
    }

    /// A day off hides what is left undone there. A block that was moved there after the day was turned off is an
    /// ordinary block, because you chose that day for it.
    ///
    /// @param offSince    when the day of this block was turned off. Null when it is not off
    /// @param newestFirst the changes of this block that count
    private static boolean isHidden(
            BlockOutcome outcome, @Nullable Instant offSince, List<FocusChange> newestFirst) {
        if (offSince == null || outcome.status() == BlockStatus.DONE || outcome.status() == BlockStatus.REPLACED) {
            return false;
        }
        return newestFirst.stream()
                .filter(change -> change.day() != null)
                .findFirst()
                .filter(move -> move.dateTime().isAfter(offSince))
                .isEmpty();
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
