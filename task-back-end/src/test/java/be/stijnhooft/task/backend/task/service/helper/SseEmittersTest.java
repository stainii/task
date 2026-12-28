package be.stijnhooft.task.backend.task.service.helper;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockAsyncContext;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ScheduledFuture;

import static java.util.Objects.requireNonNull;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/// What happens when a heartbeat and the end of a stream meet.
///
/// Over a real socket that is a race, so here the scheduler is a mock and the test runs the
/// scheduled tasks itself, in the order that used to go wrong. Spring MVC is real: how a request
/// ended - cleanly or with an error - is its answer, not the emitter's.
@ExtendWith(MockitoExtension.class)
class SseEmittersTest {

    @Mock
    private TaskScheduler scheduler;

    @Mock
    private ScheduledFuture<?> heartbeatFuture;

    @Mock
    private ScheduledFuture<?> lifetimeFuture;

    @Captor
    private ArgumentCaptor<Runnable> heartbeat;

    @Captor
    private ArgumentCaptor<Runnable> lifetime;

    private SseEmitters sseEmitters;
    private SseEmitter emitter;

    @BeforeEach
    void setUp() {
        when(scheduler.getClock()).thenReturn(Clock.systemUTC());
        doReturn(heartbeatFuture).when(scheduler).scheduleAtFixedRate(heartbeat.capture(), any(Duration.class));
        doReturn(lifetimeFuture).when(scheduler).schedule(lifetime.capture(), any(Instant.class));

        sseEmitters = new SseEmitters(scheduler, Duration.ofMinutes(20), Duration.ofSeconds(15));
        emitter = sseEmitters.createListener();
    }

    /// The resync: the stream is closed before Spring MVC has even attached the response to it.
    @Test
    void aHeartbeatAfterTheStreamWasClosedBeforeItOpenedLeavesTheCloseClean() throws Exception {
        sseEmitters.emit(emitter, "resync", null, 1);
        emitter.complete();
        heartbeat.getValue().run();

        var request = openStream();

        assertThat(request.getAsyncResult(0)).isNull();
        assertThat(request.getResponse().getContentAsString()).contains("event:resync");
    }

    /// Spring MVC never calls `onCompletion` for an emitter that was complete before it was
    /// attached, so a resync used to leave its heartbeat running for as long as the app did.
    @Test
    void aStreamClosedBeforeItOpenedIsUnregistered() {
        emitter.complete();

        assertUnregistered();
    }

    @Test
    void aHeartbeatAfterTheLifetimeIsUpLeavesTheCloseClean() throws Exception {
        var request = openStream();

        lifetime.getValue().run();
        heartbeat.getValue().run();

        assertThat(request.getAsyncResult(0)).isNull();
        assertUnregistered();
    }

    /// Spring reports this as an `IllegalStateException`, exactly like a send on a completed
    /// emitter. Only the latter is harmless.
    @Test
    void aSendThatReallyFailsEndsTheStreamWithAnErrorAndUnregistersIt() throws Exception {
        var request = openStream();

        sseEmitters.emit(emitter, "patch", null, new Unwritable());

        assertThat(request.getAsyncResult(0)).isInstanceOf(IllegalStateException.class);
        assertUnregistered();
    }

    /// Tomcat refuses to end a request it has already ended itself, which it does when a device drops
    /// its connection. The send comes from whoever just saved a patch, and that save must not fail.
    @Test
    void aStreamTheContainerAlreadyEndedDoesNotFailTheSender() throws Exception {
        var request = openStream();
        var asyncContext = (MockAsyncContext) requireNonNull(request.getRequest().getAsyncContext());
        asyncContext.addDispatchHandler(() -> {
            throw new IllegalStateException("the request has already ended");
        });

        assertThatCode(() -> sseEmitters.emitToAllListeners("patch", null, new Unwritable()))
                .doesNotThrowAnyException();

        assertUnregistered();
    }

    private void assertUnregistered() {
        assertThat(sseEmitters.sseEmitters).isEmpty();
        verify(heartbeatFuture).cancel(anyBoolean());
        verify(lifetimeFuture).cancel(anyBoolean());
    }

    private MvcResult openStream() throws Exception {
        return MockMvcBuilders.standaloneSetup(new StreamController(emitter)).build()
                .perform(get("/stream"))
                .andReturn();
    }

    @RestController
    record StreamController(SseEmitter emitter) {

        @GetMapping("/stream")
        SseEmitter stream() {
            return emitter;
        }
    }

    static class Unwritable {

        public String getValue() {
            throw new UnsupportedOperationException("cannot be written");
        }
    }
}
