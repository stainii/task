package be.stijnhooft.task.backend.notification.service;

import be.stijnhooft.task.backend.notification.domain.DailyDigest;
import be.stijnhooft.task.backend.task.DueTasks;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;

/// **The 07:30 push**: ask `task` what is due today, and if anything is, tell every registered
/// device once ([ADR-0012](../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
///
/// A plain service that knows nothing about a schedule — `DailyPushSchedule` is the only thing that
/// does, following ADR-0016's split exactly, so this can be driven from a test on a fixed date
/// instead of at 07:30.
///
/// ### Nothing here remembers anything
///
/// There is no *sent* state, per device or otherwise. A task is due-today on exactly one day, so
/// *announce once, ever* is reached by a date comparison rather than by remembering — the same move
/// ADR-0016 made on finding the due check was a state comparison and not a calendar event. Running
/// this twice on the same day sends the same notification twice, which is a scheduling question and
/// deliberately not a state one.
@Service
@RequiredArgsConstructor
@Slf4j
public class DailyPushService {

    /// How long the push service should hold the message for a device that is offline. Four hours:
    /// the message says *what is due today* and a phone switched on in the evening is better served
    /// by the overview than by a morning notification arriving at dinner. It is not zero, because a
    /// phone in a pocket at 07:30 is the normal case, not an edge one.
    private static final Duration TIME_TO_LIVE = Duration.ofHours(4);

    private final DueTasks dueTasks;
    private final PushSubscriptionService subscriptions;
    private final PushSender pushSender;
    private final Clock clock;

    public void pushWhatIsDueToday() {
        var today = LocalDate.now(clock);
        var digest = DailyDigest.of(dueTasks.namesOfTasksDueOn(today));

        if (digest.isEmpty()) {
            // Silent, and logged as silence: ADR-0009 gives the log a 30-day forensic window, and
            // "nothing was due" is the one thing the tasks themselves already say.
            log.debug("Nothing is due on {}; no notification sent.", today);
            return;
        }

        pushSender.tell(subscriptions.all(), digest.get().asServiceWorkerPayload(), TIME_TO_LIVE,
                "%s task(s) due on %s".formatted(digest.get().body(), today));
    }
}
