package be.stijnhooft.task.backend.task.service;

import be.stijnhooft.task.backend.task.TaskContexts;
import be.stijnhooft.task.backend.task.domain.Task;
import be.stijnhooft.task.backend.task.domain.TaskPatch;
import be.stijnhooft.task.backend.task.domain.TaskStatus;
import be.stijnhooft.task.backend.task.repository.TaskRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TaskContextsService implements TaskContexts {

    private final TaskRepository taskRepository;
    private final TaskPatchService taskPatchService;
    private final Clock clock;

    @Override
    public Optional<TaskContext> contextOf(UUID taskId) {
        return taskRepository.findById(taskId)
                .map(task -> new TaskContext(task.context(), task.status() == TaskStatus.OPEN));
    }

    @Override
    public void moveTo(UUID taskId, String context) {
        var task = taskRepository.findById(taskId).orElseThrow();
        taskPatchService.patch(TaskPatch.builder()
                .taskId(taskId)
                .dateTime(afterEveryPatchOf(task))
                .change("context", context)
                .build());
    }

    /// Now, or just after the task's newest patch when a device's clock runs ahead of ours. The fold
    /// orders by this date, so an earlier one could lose the move to a context patch it replaces.
    private Instant afterEveryPatchOf(Task task) {
        var now = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        var afterNewest = task.history().getLast().dateTime().truncatedTo(ChronoUnit.MILLIS).plusMillis(1);
        return now.isAfter(afterNewest) ? now : afterNewest;
    }
}
