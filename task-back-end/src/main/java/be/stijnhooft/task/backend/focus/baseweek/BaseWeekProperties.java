package be.stijnhooft.task.backend.focus.baseweek;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.file.Path;

/// One of the two is set. Both files hold the owner's data, so they stay outside this repository.
///
/// @param file      the base week to load
/// @param linksFile the links for a base week that is loaded already
@ConfigurationProperties(prefix = "task.base-week")
public record BaseWeekProperties(@Nullable Path file, @Nullable Path linksFile) {
}
