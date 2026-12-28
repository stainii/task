package be.stijnhooft.task.backend.focus.baseweek;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.file.Path;

/// @param file the base week to load. It holds the owner's data, so it stays outside this repository
@ConfigurationProperties(prefix = "task.base-week")
public record BaseWeekProperties(Path file) {
}
