package be.stijnhooft.task.backend.focus.domain;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

/// What became of a block.
///
/// The rules in [#after] exist twice: here and in the front-end's `focus-changes.ts`. Every rule has a
/// file in `/focus-fixtures/`, which both sides run.
public enum BlockStatus {

    OPEN,

    DONE;

    /// By the client's clock. Equal times fall back on the id **as text**, because `UUID#compareTo` orders
    /// differently from the client.
    private static final Comparator<FocusChange> ORDER = Comparator
            .<FocusChange, Instant>comparing(FocusChange::dateTime)
            .thenComparing(change -> change.id().toString());

    /// Applies all changes of one block, in whatever order they arrived.
    ///
    /// It walks from the newest to the oldest. A void only removes an earlier change, so this order meets
    /// the void first. The first status that was not voided is the answer.
    public static BlockStatus after(List<FocusChange> changes) {
        var voided = new HashSet<UUID>();
        for (var change : changes.stream().sorted(ORDER.reversed()).toList()) {
            if (voided.contains(change.id())) {
                continue;
            }
            if (change.status() != null) {
                return change.status();
            }
            if (change.voids() != null) {
                voided.add(change.voids());
            }
        }
        return OPEN;
    }
}
