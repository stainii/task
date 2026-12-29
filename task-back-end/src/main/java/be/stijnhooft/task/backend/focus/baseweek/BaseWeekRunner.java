package be.stijnhooft.task.backend.focus.baseweek;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

import java.util.Objects;

/// Loads the base week, or its links, and stops the application. Behind a profile, as `ContextMoveRunner` is.
@Slf4j
@Configuration
@Profile("base-week")
@EnableConfigurationProperties(BaseWeekProperties.class)
@RequiredArgsConstructor
class BaseWeekRunner implements ApplicationRunner {

    private final BaseWeekProperties properties;
    private final BaseWeekLoader loader;
    private final ConfigurableApplicationContext applicationContext;

    @Override
    public void run(ApplicationArguments args) {
        if (properties.linksFile() != null) {
            loader.link(properties.linksFile());
            log.info("The blocks of the base week have the links of the file.");
        } else {
            loader.load(Objects.requireNonNull(properties.file(), "Set the file to load."));
            log.info("The base week is loaded, and this week and next week are planned.");
        }
        applicationContext.close();
    }
}
