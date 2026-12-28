package be.stijnhooft.task.backend.notification.service;

import be.stijnhooft.task.backend.focus.StartingBlocks;
import be.stijnhooft.task.backend.notification.domain.BlockStart;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/// One push at the start of every open focus block
/// ([ADR-0012](../../../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
///
/// It asks which blocks started since the previous run, so a second run finds nothing. The previous run is kept
/// in memory only, and at start-up it is *now*. So a restart sends no late push. The accepted cost is that a
/// block that starts during a restart stays silent.
@Service
public class BlockPushService {

    /// A run can be late, for example when the database did not answer. After this, a start is old news.
    private static final Duration LATEST = Duration.ofMinutes(5);

    private final StartingBlocks startingBlocks;
    private final PushSender pushSender;
    private final Clock clock;

    private Instant previousRun;

    public BlockPushService(StartingBlocks startingBlocks, PushSender pushSender, Clock clock) {
        this.startingBlocks = startingBlocks;
        this.pushSender = pushSender;
        this.clock = clock;
        this.previousRun = clock.instant();
    }

    public synchronized void pushWhatStartsNow() {
        var now = clock.instant();
        // Also when the clock was set back. Going back with it would send the same start again.
        if (!now.isAfter(previousRun)) {
            return;
        }
        var earliest = now.minus(LATEST);
        var after = previousRun.isAfter(earliest) ? previousRun : earliest;
        var starting = startingBlocks.openBlocksStartingIn(after, now);
        // After the question and before the first push. A failed question is asked again by the next run, and a
        // failed push is not sent twice.
        previousRun = now;

        for (var block : starting) {
            // A phone that was off should not hear about a block that is over.
            pushSender.tellEveryDevice(BlockStart.payloadFor(block), Duration.ofMinutes(block.minutes()),
                    "a block of %s that starts".formatted(block.topic()));
        }
    }
}
