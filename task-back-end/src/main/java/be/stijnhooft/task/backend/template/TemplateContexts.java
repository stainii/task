package be.stijnhooft.task.backend.template;

import java.util.Optional;
import java.util.UUID;

/// What `template` accepts from the one-off context move
/// ([#115](https://github.com/stainii/task/issues/115)), the mirror of
/// [be.stijnhooft.task.backend.task.TaskContexts].
public interface TemplateContexts {

    /// Empty when there is no such template.
    Optional<String> contextOf(UUID templateId);

    /// Changes only the context. The trigger and `activeSince` stay, so the next firing date does too.
    void moveTo(UUID templateId, String context);
}
