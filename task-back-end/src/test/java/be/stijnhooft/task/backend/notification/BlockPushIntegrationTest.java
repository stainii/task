package be.stijnhooft.task.backend.notification;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.TestClock;
import be.stijnhooft.task.backend.focus.StartingBlocks;
import be.stijnhooft.task.backend.focus.TopicMother;
import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.notification.domain.PushSubscription;
import be.stijnhooft.task.backend.notification.repository.PushSubscriptionRepository;
import be.stijnhooft.task.backend.notification.service.BlockPushService;
import be.stijnhooft.task.backend.notification.service.PushSender;
import be.stijnhooft.task.backend.notification.service.PushSubscriptionService;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/// From a block in the database to what a push service receives, with a clock the test moves.
///
/// The database also holds blocks of other tests, and the text of a push is encrypted. So every test gives its
/// block a length of its own. The `TTL` of a push is that length, which tells whose push it is.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BlockPushIntegrationTest extends AbstractIntegrationTestCases {

    private static final LocalDate A_MONDAY = LocalDate.of(2026, 3, 2);
    private static final AtomicInteger LENGTHS = new AtomicInteger(100);

    @Autowired
    private StartingBlocks startingBlocks;

    @Autowired
    private PushSubscriptionService subscriptionService;

    @Autowired
    private PushSender pushSender;

    @Autowired
    private TopicRepository topicRepository;

    @Autowired
    private FocusBlockRepository blockRepository;

    @Autowired
    private FocusChangeRepository changeRepository;

    @Autowired
    private PushSubscriptionRepository subscriptions;

    private final int minutes = LENGTHS.incrementAndGet();
    private final TestClock clock = TestClock.atNoonOn(A_MONDAY);
    private final UUID device = UUID.randomUUID();
    private StubPushService pushService;

    @BeforeEach
    void registerADevice() throws IOException {
        pushService = new StubPushService();
        subscriptions.save(PushSubscription.of(device, pushService.endpointFor(device.toString()),
                "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
                "BTBZMqHH6r4Tts7J_aSIgg", clock.instant()));
    }

    @AfterEach
    void forgetTheDevice() {
        subscriptions.deleteById(device);
        pushService.stop();
    }

    @Test
    void aBlockSendsOnePushAtItsStart() {
        aBlockAt("18:00");
        var service = startedAt("17:58:30");

        runAt(service, "17:59:00");
        assertThat(pushes()).isZero();

        runAt(service, "18:00:00");
        assertThat(pushes()).isOne();

        runAt(service, "18:01:00");
        assertThat(pushes()).isOne();
    }

    @Test
    void aJobThatRunsTwiceSendsOnePush() {
        aBlockAt("18:00");
        var service = startedAt("17:59:30");

        runAt(service, "18:00:00");
        runAt(service, "18:00:00");
        // The clock of the server was set back a little.
        runAt(service, "17:59:58");
        runAt(service, "18:00:01");

        assertThat(pushes()).isOne();
    }

    @Test
    void aRestartSendsNoLatePush() {
        aBlockAt("18:00");
        runAt(startedAt("17:59:30"), "18:00:00");

        var restarted = startedAt("18:00:20");
        runAt(restarted, "18:01:00");

        assertThat(pushes()).isOne();
    }

    /// The server started with its clock hours ahead, and the clock was corrected after that.
    @Test
    void aClockThatIsCorrectedByHoursDoesNotSilenceTheNextBlocks() {
        aBlockAt("18:00");
        var service = startedAt("23:41:00");

        runAt(service, "17:58:00");
        runAt(service, "17:59:00");
        assertThat(pushes()).isZero();

        runAt(service, "18:00:00");
        assertThat(pushes()).isOne();
    }

    /// The process was frozen, as on a computer that slept.
    @Test
    void aRunThatIsMuchTooLateSendsNothing() {
        aBlockAt("18:00");
        runAt(startedAt("17:59:30"), "18:05:01");
        assertThat(pushes()).isZero();
    }

    @Test
    void aRunThatIsAFewMinutesLateStillSends() {
        aBlockAt("18:00");
        runAt(startedAt("17:59:30"), "18:04:59");
        assertThat(pushes()).isOne();
    }

    @Test
    void aBlockThatIsMovedAfterItsPushSpeaksAgainAtItsNewTime() {
        var block = aBlockAt("18:00");
        var service = startedAt("17:59:30");
        runAt(service, "18:00:00");

        change(block, null, LocalTime.of(20, 30));
        runAt(service, "18:01:00");
        assertThat(pushes()).isOne();

        runAt(service, "20:29:00");
        runAt(service, "20:30:00");
        assertThat(pushes()).isEqualTo(2);
    }

    @Test
    void aBlockThatIsTickedOffJustBeforeItsStartSendsNothing() {
        var block = aBlockAt("18:00");
        var service = startedAt("17:58:30");
        runAt(service, "17:59:00");

        change(block, BlockStatus.DONE, null);
        runAt(service, "18:00:00");

        assertThat(pushes()).isZero();
    }

    /// The database gives no answer at 18:00: first about the blocks, and in the other case about the devices.
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void aRunThatFailsBeforeItSendsIsMadeUpForByTheNext(boolean blocksFail) {
        aBlockAt("18:00");
        moveClockTo("17:59:30");
        var noAnswer = new IllegalStateException("The database does not answer.");
        var blocks = mock(StartingBlocks.class, delegatesTo(startingBlocks));
        var devices = mock(PushSubscriptionService.class);
        when(devices.all()).thenAnswer(_ -> subscriptionService.all());
        if (blocksFail) {
            doThrow(noAnswer).doAnswer(delegatesTo(startingBlocks)).when(blocks).openBlocksStartingIn(any(), any());
        } else {
            when(devices.all()).thenThrow(noAnswer).thenAnswer(_ -> subscriptionService.all());
        }
        var service = new BlockPushService(blocks, devices, pushSender, clock);

        assertThatThrownBy(() -> runAt(service, "18:00:00")).isSameAs(noAnswer);
        runAt(service, "18:01:00");
        runAt(service, "18:02:00");

        assertThat(pushes()).isOne();
    }

    @Test
    void aPushThatFailsIsNotSentAgain() {
        aBlockAt("18:00");
        pushService.answerWith(503);
        var service = startedAt("17:59:30");

        runAt(service, "18:00:00");
        runAt(service, "18:01:00");

        assertThat(pushes()).isOne();
    }

    private long pushes() {
        return pushService.received.stream()
                .filter(push -> push.headers().get("Ttl").equals(String.valueOf(minutes * 60)))
                .count();
    }

    private BlockPushService startedAt(String time) {
        moveClockTo(time);
        return new BlockPushService(startingBlocks, subscriptionService, pushSender, clock);
    }

    private void runAt(BlockPushService service, String time) {
        moveClockTo(time);
        service.pushWhatStartsNow();
    }

    private void moveClockTo(String time) {
        clock.moveTo(A_MONDAY.atTime(LocalTime.parse(time)).atZone(TestClock.ZONE).toInstant());
    }

    private FocusBlock aBlockAt(String start) {
        var topic = topicRepository.save(TopicMother.topicNamed("Piano"));
        var block = new FocusBlock(UUID.randomUUID(), UUID.randomUUID(), topic.id(), A_MONDAY, minutes,
                LocalTime.parse(start), null, null);
        blockRepository.addIfNew(block);
        return block;
    }

    private void change(FocusBlock block, @Nullable BlockStatus status, @Nullable LocalTime movedTo) {
        changeRepository.addIfNew(new FocusChange(UUID.randomUUID(), block.id(), Instant.now(clock), status, null,
                movedTo == null ? null : A_MONDAY, movedTo, null, null, null));
    }
}
