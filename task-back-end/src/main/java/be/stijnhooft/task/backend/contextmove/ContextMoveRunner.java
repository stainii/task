package be.stijnhooft.task.backend.contextmove;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

import java.io.IOException;
import java.nio.file.Files;

/// Runs the move once and stops the application.
///
/// Behind the `context-move` profile, for the reason `MigrationRunner` is behind its own: a property
/// that defaulted somewhere must not be able to start it.
@Slf4j
@Configuration
@Profile("context-move")
@EnableConfigurationProperties(ContextMoveProperties.class)
@RequiredArgsConstructor
class ContextMoveRunner implements ApplicationRunner {

    private final ContextMoveProperties properties;
    private final ContextMove contextMove;
    private final ConfigurableApplicationContext applicationContext;

    @Override
    public void run(ApplicationArguments args) throws IOException {
        var plan = contextMove.plan(ContextMoveList.parse(Files.readAllLines(properties.file())));
        log.info("{}\n{}", properties.dryRun() ? "Dry run, nothing is written." : "Moving.", plan.render());
        if (!properties.dryRun()) {
            contextMove.apply(plan);
            log.info("Moved {} task(s) and {} template(s).", plan.tasks().size(), plan.templates().size());
        }
        applicationContext.close();
    }
}
