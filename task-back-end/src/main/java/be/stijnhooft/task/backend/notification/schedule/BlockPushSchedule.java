package be.stijnhooft.task.backend.notification.schedule;

import be.stijnhooft.task.backend.notification.service.BlockPushService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;

/// Looks every minute, on the minute, for focus blocks that start. So a push arrives when its block starts, and not
/// up to a minute later.
///
/// `task.block-push.enabled=false` switches it off for the test suite and for the one-off commands.
/// Production never sets it.
@Configuration
@ConditionalOnProperty(name = "task.block-push.enabled", matchIfMissing = true)
@RequiredArgsConstructor
public class BlockPushSchedule {

    private final BlockPushService blockPushService;

    @Scheduled(cron = "0 * * * * *", zone = "${task.time-zone}")
    public void tick() {
        blockPushService.pushWhatStartsNow();
    }
}
