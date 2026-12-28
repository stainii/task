package be.stijnhooft.task.backend.task;

import java.util.Optional;
import java.util.UUID;

/// What `task` accepts from the one-off context move
/// ([#115](https://github.com/stainii/task/issues/115)): read a task's context, and change it.
///
/// A port for the reason [TaskImport] is one: `Task` and `TaskPatch` are internal to this module
/// (ADR-0003).
public interface TaskContexts {

    /// The context of a task, and whether it is still open. Empty when there is no such task.
    Optional<TaskContext> contextOf(UUID taskId);

    /// Moves an open task with an ordinary patch that carries only its context, so it gets a
    /// sequence and reaches every device.
    void moveTo(UUID taskId, String context);

    record TaskContext(String context, boolean open) {
    }
}
