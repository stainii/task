package be.stijnhooft.task.backend.notification;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.TestClock;
import be.stijnhooft.task.backend.focus.EveningReview;
import be.stijnhooft.task.backend.focus.TopicMother;
import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.notification.domain.PushSubscription;
import be.stijnhooft.task.backend.notification.repository.PushSubscriptionRepository;
import be.stijnhooft.task.backend.notification.service.EveningPushService;
import be.stijnhooft.task.backend.notification.service.PushSender;
import be.stijnhooft.task.backend.notification.service.PushSubscriptionService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

/// From the blocks in the database to what a push service receives, with a clock the test moves.
///
/// One push is about all blocks of a day, and the database also holds blocks of other tests. So every test has a
/// day of its own, in a year that no other test uses.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EveningPushIntegrationTest extends AbstractIntegrationTestCases {

    private static final AtomicInteger DAYS = new AtomicInteger();

    @Autowired
    private EveningReview eveningReview;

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

    private final LocalDate today = LocalDate.of(2024, 6, 3).plusDays(DAYS.getAndIncrement());
    private final TestClock clock = TestClock.atNoonOn(today);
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
    void anEveningWithNothingOpenSendsNothing() {
        tickOff(aBlockAt("18:00"));

        runAt("21:00:00");

        assertThat(pushService.received).isEmpty();
    }

    /// A late run sends as well. No push arrives after midnight.
    @ParameterizedTest
    @CsvSource({"21:00:00, 10800", "22:30:00, 5400"})
    void allOpenBlocksOfTodayShareOnePushThatExpiresAtMidnight(String time, String secondsToLive) {
        aBlockAt("07:15");
        aBlockAt("18:00");

        runAt(time);

        assertThat(pushService.received).singleElement()
                .satisfies(push -> assertThat(push.headers().get("Ttl")).isEqualTo(secondsToLive));
    }

    @Test
    void aBlockThatEndsAfterNineSendsNothing() {
        aBlockAt("20:30");

        runAt("21:00:00");

        assertThat(pushService.received).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"20:59:00", "20:59:59"})
    void aTimerThatFiresAMomentEarlyStillSends(String time) {
        aBlockAt("18:00");

        runAt(time);

        assertThat(pushService.received).hasSize(1);
    }

    /// The clock of the server was corrected after the timer was set, or the computer slept.
    @ParameterizedTest
    @ValueSource(strings = {"14:35:00", "20:58:59"})
    void aRunAtAnotherTimeOfDaySendsNothing(String time) {
        aBlockAt("18:00");

        runAt(time);

        assertThat(pushService.received).isEmpty();
    }

    private void runAt(String time) {
        clock.moveTo(today.atTime(LocalTime.parse(time)).atZone(TestClock.ZONE).toInstant());
        new EveningPushService(eveningReview, subscriptionService, pushSender, clock).pushWhatIsStillOpen();
    }

    private FocusBlock aBlockAt(String start) {
        var topic = topicRepository.save(TopicMother.topicNamed("Piano"));
        var block = new FocusBlock(UUID.randomUUID(), UUID.randomUUID(), topic.id(), today, 45,
                LocalTime.parse(start), null, null);
        blockRepository.addIfNew(block);
        return block;
    }

    private void tickOff(FocusBlock block) {
        changeRepository.addIfNew(new FocusChange(UUID.randomUUID(), block.id(), Instant.now(clock),
                BlockStatus.DONE, null, null, null, null, null, null));
    }
}
