package be.stijnhooft.task.backend.notification.schedule;

import be.stijnhooft.task.backend.notification.service.EveningPushService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;

/// Asks at 21:00 whether a focus block of today is still open.
///
/// `task.evening-push.enabled=false` switches it off for the test suite and for the one-off commands.
/// Production never sets it.
@Configuration
@ConditionalOnProperty(name = "task.evening-push.enabled", matchIfMissing = true)
@RequiredArgsConstructor
public class EveningPushSchedule {

    private final EveningPushService eveningPushService;

    @Scheduled(cron = "0 0 21 * * *", zone = "${task.time-zone}")
    public void tick() {
        eveningPushService.pushWhatIsStillOpen();
    }
}
