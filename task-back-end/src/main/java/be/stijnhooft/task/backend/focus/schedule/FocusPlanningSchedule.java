package be.stijnhooft.task.backend.focus.schedule;

import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;

import java.util.concurrent.TimeUnit;

/// Plans at start-up and every hour, in the shape of `DueCheckSchedule`, which explains it.
///
/// `task.focus-planning.enabled=false` switches it off for the test suite and for the one-off commands.
/// Production never sets it.
@Configuration
@ConditionalOnProperty(name = "task.focus-planning.enabled", matchIfMissing = true)
@RequiredArgsConstructor
public class FocusPlanningSchedule {

    private final FocusPlanner focusPlanner;

    @Scheduled(fixedDelay = 1, initialDelay = 0, timeUnit = TimeUnit.HOURS)
    public void tick() {
        focusPlanner.plan();
    }
}
