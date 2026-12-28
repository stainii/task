package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

/// What became of a block.
///
/// The rules in [#after] exist twice: here and in the front-end's `focus-changes.ts`. Every rule has a
/// file in `/focus-fixtures/`, which both sides run.
///
/// @param reason set only when the block is not done, and even then optional
/// @param day    where the block was moved to, together with `start`. Null when it is where it was planned
public record BlockOutcome(
        BlockStatus status,
        @Nullable NotDoneReason reason,
        @Nullable LocalDate day,
        @Nullable LocalTime start) {

    /// By the client's clock. Equal times fall back on the id **as text**, because `UUID#compareTo` orders
    /// differently from the client.
    private static final Comparator<FocusChange> ORDER = Comparator
            .<FocusChange, Instant>comparing(FocusChange::dateTime)
            .thenComparing(change -> change.id().toString());

    /// Applies all changes of one block, in whatever order they arrived.
    ///
    /// It walks from the newest to the oldest. A void only removes an earlier change, so this order meets
    /// the void first. The first status that was not voided wins, and so does the first move.
    public static BlockOutcome after(List<FocusChange> changes) {
        var voided = new HashSet<UUID>();
        FocusChange status = null;
        FocusChange move = null;
        for (var change : changes.stream().sorted(ORDER.reversed()).toList()) {
            if (voided.contains(change.id())) {
                continue;
            }
            if (change.voids() != null) {
                voided.add(change.voids());
            }
            if (status == null && change.status() != null) {
                status = change;
            }
            if (move == null && change.day() != null) {
                move = change;
            }
        }
        return new BlockOutcome(
                status == null || status.status() == null ? BlockStatus.OPEN : status.status(),
                status == null ? null : status.reason(),
                move == null ? null : move.day(),
                move == null ? null : move.start());
    }
}
