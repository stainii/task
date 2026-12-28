package be.stijnhooft.task.backend.notification.service;

import be.stijnhooft.task.backend.focus.StartingBlocks;
import be.stijnhooft.task.backend.notification.domain.BlockStart;
import be.stijnhooft.task.backend.notification.domain.PushSubscription;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/// One push at the start of every open focus block
/// ([ADR-0012](../../../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
///
/// It asks which blocks started since the previous run, so a second run finds nothing. The previous run is kept
/// in memory only, and at start-up it is *now*. So a restart sends no late push. The accepted cost is that a
/// block that starts during a restart stays silent.
@Service
public class BlockPushService {

    /// A run can be late, for example when the database did not answer. After this, a start is old news.
    private static final Duration MAX_LOOK_BACK = Duration.ofMinutes(5);

    private final StartingBlocks startingBlocks;
    private final PushSubscriptionService subscriptions;
    private final PushSender pushSender;
    private final Clock clock;

    private Instant previousRun;

    public BlockPushService(StartingBlocks startingBlocks, PushSubscriptionService subscriptions,
                            PushSender pushSender, Clock clock) {
        this.startingBlocks = startingBlocks;
        this.subscriptions = subscriptions;
        this.pushSender = pushSender;
        this.clock = clock;
        this.previousRun = clock.instant();
    }

    public synchronized void pushWhatStartsNow() {
        var now = clock.instant();
        if (!now.isAfter(previousRun)) {
            // The clock was set back. After a small step, going back with it would send the same start again. A
            // large step means that the clock was wrong, for example after a reboot, and counts as a restart.
            if (previousRun.isAfter(now.plus(MAX_LOOK_BACK))) {
                previousRun = now;
            }
            return;
        }
        var earliest = now.minus(MAX_LOOK_BACK);
        var after = previousRun.isAfter(earliest) ? previousRun : earliest;
        var starting = startingBlocks.openBlocksStartingIn(after, now);
        var devices = starting.isEmpty() ? List.<PushSubscription>of() : subscriptions.all();
        // After both questions and before the first push. When a question fails, the next run asks it again. When
        // a push fails, no run sends it again.
        previousRun = now;

        for (var block : starting) {
            // A phone that was off should not hear about a block that is over.
            pushSender.tell(devices, BlockStart.payloadFor(block), Duration.ofMinutes(block.minutes()),
                    "a block of %s that starts".formatted(block.topic()));
        }
    }
}
