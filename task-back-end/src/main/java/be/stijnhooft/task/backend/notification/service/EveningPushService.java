package be.stijnhooft.task.backend.notification.service;

import be.stijnhooft.task.backend.focus.EveningReview;
import be.stijnhooft.task.backend.notification.domain.OpenBlocks;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalTime;
import java.time.ZonedDateTime;

/// The 21:00 push: one message about the blocks of today that the review asks about, or none
/// ([ADR-0012](../../../../../../../../../../docs/adr/0012-one-push-at-0730-derived-not-stored.md)).
///
/// Like the 07:30 push it remembers nothing. So two runs on one evening send two pushes.
@Service
@RequiredArgsConstructor
@Slf4j
public class EveningPushService {

    /// A timer can fire a moment early. A run before this is not early but wrong: the clock was corrected after
    /// the timer was set, or the computer slept until the next day. It would ask about blocks still to come.
    private static final LocalTime EARLIEST = EveningReview.START.minusMinutes(1);

    private final EveningReview eveningReview;
    private final PushSubscriptionService subscriptions;
    private final PushSender pushSender;
    private final Clock clock;

    public void pushWhatIsStillOpen() {
        var now = ZonedDateTime.now(clock);
        if (now.toLocalTime().isBefore(EARLIEST)) {
            log.warn("The evening push ran at {}, so it sent nothing.", now);
            return;
        }
        var today = now.toLocalDate();
        var topics = eveningReview.topicsToReviewOn(today);
        if (topics.isEmpty()) {
            log.debug("The review of {} has nothing to ask; no notification sent.", today);
            return;
        }
        // A phone that was off should not hear tomorrow what was open today.
        var untilMidnight = Duration.between(now, today.plusDays(1).atStartOfDay(clock.getZone()));
        pushSender.tell(subscriptions.all(), OpenBlocks.payloadFor(topics), untilMidnight,
                "open blocks of %s topic(s) on %s".formatted(topics.size(), today));
    }
}
