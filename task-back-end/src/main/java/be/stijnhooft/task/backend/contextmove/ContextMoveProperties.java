package be.stijnhooft.task.backend.contextmove;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.nio.file.Path;

/// @param file   the approved list. It holds the owner's data, so it stays outside this repository
/// @param dryRun prints what would change and writes nothing. On unless it is switched off
@ConfigurationProperties(prefix = "task.context-move")
public record ContextMoveProperties(Path file, @DefaultValue("true") boolean dryRun) {
}
