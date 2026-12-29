package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

/// What became of a block.
///
/// The rules in [#after] and [#thatCount] exist twice: here and in the front-end's `focus-changes.ts`. Every rule has a
/// file in `/focus-fixtures/`, which both sides run.
///
/// @param reason set only when the block is not done, and even then optional
/// @param day    where the block was moved to, together with `start`. Null when it is where it was planned
/// @param replaces the block it counted for as well. Only when it is done, and even then optional
public record BlockOutcome(
        BlockStatus status,
        @Nullable NotDoneReason reason,
        @Nullable LocalDate day,
        @Nullable LocalTime start,
        @Nullable UUID replaces) {

    /// By the client's clock. Equal times fall back on the id **as text**, because `UUID#compareTo` orders
    /// differently from the client.
    private static final Comparator<FocusChange> ORDER = Comparator
            .<FocusChange, Instant>comparing(FocusChange::dateTime)
            .thenComparing(change -> change.id().toString());

    /// Applies all changes of one block, in whatever order they arrived. The newest status wins, and so does
    /// the newest move.
    public static BlockOutcome after(List<FocusChange> changes) {
        var counting = thatCount(changes);
        var status = counting.stream().filter(change -> change.status() != null).findFirst().orElse(null);
        var move = counting.stream().filter(change -> change.day() != null).findFirst().orElse(null);
        return new BlockOutcome(
                status == null || status.status() == null ? BlockStatus.OPEN : status.status(),
                status == null ? null : status.reason(),
                move == null ? null : move.day(),
                move == null ? null : move.start(),
                status == null ? null : status.replaces());
    }

    /// The same block when another one counted for it. What you did yourself stays done.
    BlockOutcome replaced() {
        return status == BlockStatus.DONE ? this : new BlockOutcome(BlockStatus.REPLACED, null, day, start, null);
    }

    /// The changes that set something and were not undone, newest first.
    ///
    /// It walks from the newest to the oldest. A void only removes an earlier change, so this order meets
    /// the void first.
    public static List<FocusChange> thatCount(List<FocusChange> changes) {
        var voided = new HashSet<UUID>();
        var counting = new ArrayList<FocusChange>();
        for (var change : changes.stream().sorted(ORDER.reversed()).toList()) {
            if (voided.contains(change.id())) {
                continue;
            }
            if (change.voids() == null) {
                counting.add(change);
            } else {
                voided.add(change.voids());
            }
        }
        return counting;
    }
}
