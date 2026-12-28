package be.stijnhooft.task.backend.contextmove;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.task.Importance;
import be.stijnhooft.task.backend.task.domain.Task;
import be.stijnhooft.task.backend.task.domain.TaskPatch;
import be.stijnhooft.task.backend.task.domain.TaskStatus;
import be.stijnhooft.task.backend.task.repository.TaskRepository;
import be.stijnhooft.task.backend.task.service.TaskPatchService;
import be.stijnhooft.task.backend.task.service.TaskService;
import be.stijnhooft.task.backend.template.domain.TaskDefinition;
import be.stijnhooft.task.backend.template.domain.TaskTemplate;
import be.stijnhooft.task.backend.template.domain.Trigger;
import be.stijnhooft.task.backend.template.repository.TaskTemplateRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Flux;
import reactor.test.StepVerifier;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ContextMoveIntegrationTest extends AbstractIntegrationTestCases {

    private static final ParameterizedTypeReference<ServerSentEvent<String>> EVENT =
            new ParameterizedTypeReference<>() {
            };

    @LocalServerPort
    private int port;

    @Autowired
    private ContextMove contextMove;

    @Autowired
    private TaskService taskService;

    @Autowired
    private TaskPatchService taskPatchService;

    @Autowired
    private TaskRepository taskRepository;

    @Autowired
    private TaskTemplateRepository taskTemplateRepository;

    @Autowired
    private Clock clock;

    @Test
    void aDryRunWritesNothingAndASecondRunChangesNothing() {
        var task = task(TaskStatus.OPEN);
        var template = template();
        var list = new ContextMoveList(Map.of(task.id(), "Guitar", template.id(), "Guitar"));

        var plan = contextMove.plan(list);

        assertThat(plan.tasks()).containsExactly(new ContextMove.Move(task.id(), "music", "Guitar"));
        assertThat(plan.templates()).containsExactly(new ContextMove.Move(template.id(), "music", "Guitar"));
        assertThat(stored(task)).isEqualTo(task);
        assertThat(taskTemplateRepository.findById(template.id())).contains(template);

        contextMove.apply(plan);

        assertThat(contextMove.plan(list)).isEqualTo(new ContextMove.Plan(List.of(), List.of(), 0, 2));
    }

    @Test
    void aMovedTaskKeepsItsNewContextAfterALaterPatch() {
        var task = task(TaskStatus.OPEN);

        move(task.id(), "Guitar");
        taskPatchService.patch(patch(task, clock.instant().plusMillis(5), "name", "renamed later"));

        assertThat(stored(task).context()).isEqualTo("Guitar");
        assertThat(stored(task).name()).isEqualTo("renamed later");
    }

    /// The fold orders by the client's clock, so a device that runs ahead would otherwise win back
    /// the context it set before the move.
    @Test
    void aMoveWinsFromAnEarlierPatchByADeviceWhoseClockRunsAhead() {
        var task = task(TaskStatus.OPEN);
        taskPatchService.patch(patch(task, clock.instant().plus(1, ChronoUnit.HOURS), "context", "piano"));

        move(task.id(), "Guitar");

        assertThat(stored(task).context()).isEqualTo("Guitar");
    }

    @Test
    void aConnectedClientReceivesTheMoveAsAPatchOfItsContextAlone() {
        var task = task(TaskStatus.OPEN);
        var snapshot = taskService.snapshot();

        StepVerifier.create(patchesOf(task, snapshot.epoch() + ":" + snapshot.watermark()))
                .then(() -> move(task.id(), "Guitar"))
                .assertNext(event -> assertThat(event.data()).contains("\"changes\":{\"context\":\"Guitar\"}"))
                .thenCancel()
                .verify(Duration.ofSeconds(20));
    }

    @Test
    void aClosedTaskStaysAsItIs() {
        var task = task(TaskStatus.COMPLETED);

        var plan = contextMove.plan(new ContextMoveList(Map.of(task.id(), "Guitar")));

        assertThat(plan).isEqualTo(new ContextMove.Plan(List.of(), List.of(), 1, 0));
    }

    @Test
    void aMovedTemplateKeepsItsActiveSinceAndItsTrigger() {
        var template = template();

        move(template.id(), "Guitar");

        var moved = taskTemplateRepository.findById(template.id()).orElseThrow();
        assertThat(moved.context()).isEqualTo("Guitar");
        assertThat(moved).usingRecursiveComparison().ignoringFields("context", "version").isEqualTo(template);
        // Due ten days after activeSince, which is tomorrow: not today, so the move did not wake it.
        var today = LocalDate.now(clock);
        assertThat(moved.firingDateOn(today, false, null)).isEmpty();
        assertThat(moved.firingDateOn(today.plusDays(1), false, null)).contains(today.plusDays(1));
    }

    @Test
    void anUnknownIdRefusesTheWholeList() {
        var task = task(TaskStatus.OPEN);
        var unknown = UUID.randomUUID();

        assertThatIllegalArgumentException()
                .isThrownBy(() -> contextMove.plan(
                        new ContextMoveList(Map.of(task.id(), "Guitar", unknown, "Guitar"))))
                .withMessageContaining(unknown.toString());
    }

    private void move(UUID id, String context) {
        contextMove.apply(contextMove.plan(new ContextMoveList(Map.of(id, context))));
    }

    private Task stored(Task task) {
        return taskRepository.findById(task.id()).orElseThrow();
    }

    private Task task(TaskStatus status) {
        var created = taskService.create(Task.builderForInitialTask(clock)
                .name("a task to move")
                .context("music")
                .status(status)
                .build());
        return stored(created);
    }

    private TaskTemplate template() {
        var saved = taskTemplateRepository.save(TaskTemplate.of(
                UUID.randomUUID(),
                "a template to move",
                "music",
                LocalDate.now(clock).minusDays(9),
                Trigger.MinMax.ofIntervalAndWindow(10, 3),
                List.of(TaskDefinition.of(UUID.randomUUID(), "practise", null, null, Importance.IMPORTANT, null))));
        return taskTemplateRepository.findById(saved.id()).orElseThrow();
    }

    private static TaskPatch patch(Task task, Instant dateTime, String field, String value) {
        return TaskPatch.builder().taskId(task.id()).dateTime(dateTime).change(field, value).build();
    }

    private Flux<ServerSentEvent<String>> patchesOf(Task task, String lastEventId) {
        return WebTestClient.bindToServer()
                .baseUrl("http://localhost:" + port)
                .responseTimeout(Duration.ofSeconds(30))
                .build()
                .get()
                .uri("/api/task-patches")
                .header("Authorization", getAuthorizationHeaderForUser())
                .header("Last-Event-ID", lastEventId)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .exchange()
                .expectStatus().isOk()
                .returnResult(EVENT)
                .getResponseBody()
                .filter(event -> String.valueOf(event.data()).contains(task.id().toString()));
    }
}
