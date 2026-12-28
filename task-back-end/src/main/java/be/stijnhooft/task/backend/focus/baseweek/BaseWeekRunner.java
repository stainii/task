package be.stijnhooft.task.backend.focus.baseweek;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/// Loads the base week once and stops the application. Behind a profile, as `ContextMoveRunner` is.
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
        loader.load(properties.file());
        log.info("The base week is loaded, and this week and next week are planned.");
        applicationContext.close();
    }
}
