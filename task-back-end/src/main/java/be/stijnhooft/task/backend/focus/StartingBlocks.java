package be.stijnhooft.task.backend.focus;

import java.time.Instant;
import java.util.List;

/// What `focus` answers about blocks that start, in the shape of `task`'s `DueTasks`. `notification` asks it
/// every minute ([ADR-0012](../../../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
public interface StartingBlocks {

    /// The open blocks that start later than `after`, and not later than `upTo`. So two windows that follow each
    /// other never both hold the same start.
    ///
    /// A moved block starts at its new time. A block without a time starts at its reminder time, or never.
    List<StartingBlock> openBlocksStartingIn(Instant after, Instant upTo);
}
