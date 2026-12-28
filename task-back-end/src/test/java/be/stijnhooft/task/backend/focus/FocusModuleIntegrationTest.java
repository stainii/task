package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.TestClock;
import be.stijnhooft.task.backend.focus.domain.FixedHours;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import org.assertj.core.groups.Tuple;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.modulith.test.ApplicationModuleTest;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.UUID;

import static be.stijnhooft.task.backend.focus.TopicMother.at;
import static be.stijnhooft.task.backend.focus.TopicMother.labelled;
import static be.stijnhooft.task.backend.focus.TopicMother.pausedTopic;
import static be.stijnhooft.task.backend.focus.TopicMother.topic;
import static java.time.DayOfWeek.MONDAY;
import static java.time.DayOfWeek.SATURDAY;
import static java.time.DayOfWeek.SUNDAY;
import static org.assertj.core.api.Assertions.assertThat;

/// `focus` starts alone, which proves that it needs no other module.
@ApplicationModuleTest(extraIncludes = "config", webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class FocusModuleIntegrationTest extends AbstractIntegrationTestCases {

    @LocalServerPort
    private int port;

    @Autowired
    private TopicRepository topicRepository;

    @Autowired
    private FixedHoursRepository fixedHoursRepository;

    @Autowired
    private FocusBlockRepository blockRepository;

    @Autowired
    private FocusPlanner focusPlanner;

    @Autowired
    private Clock clock;

    @Test
    void plansThisWeekAndNextWeekAndNothingMoreTheSecondTime() {
        var topic = topicRepository.save(topic(at(MONDAY, "18:00"), labelled(SATURDAY, "Saturday afternoon", "13:30")));
        var midweek = TestClock.atNoonOn(LocalDate.of(2026, 5, 13));

        plannerAt(midweek).plan();
        var planned = blocksOf(topic);
        plannerAt(midweek).plan();

        assertThat(planned)
                .extracting(FocusBlock::day, FocusBlock::startTime, FocusBlock::label, FocusBlock::reminderTime)
                .containsExactlyInAnyOrder(
                        tuple("2026-05-11", "18:00", null, null),
                        tuple("2026-05-16", null, "Saturday afternoon", "13:30"),
                        tuple("2026-05-18", "18:00", null, null),
                        tuple("2026-05-23", null, "Saturday afternoon", "13:30"));
        assertThat(blocksOf(topic)).containsExactlyInAnyOrderElementsOf(planned);
    }

    /// The clocks change on the Sunday of both weeks: 02:30 happens never, or twice.
    @ParameterizedTest
    @ValueSource(strings = {"2026-03-23", "2026-10-19"})
    void aWeekWithAClockChangeIsPlannedOnceWithItsOwnTimes(LocalDate monday) {
        var topic = topicRepository.save(topic(at(SUNDAY, "02:30"), at(SUNDAY, "18:00")));
        var clock = TestClock.atNoonOn(monday);

        for (var day = 0; day < 7; day++) {
            clock.moveTo(monday.plusDays(day));
            plannerAt(clock).plan();
        }

        assertThat(blocksOf(topic))
                .extracting(FocusBlock::day, FocusBlock::startTime)
                .containsExactlyInAnyOrder(
                        Tuple.tuple(monday.plusDays(6), LocalTime.of(2, 30)),
                        Tuple.tuple(monday.plusDays(6), LocalTime.of(18, 0)),
                        Tuple.tuple(monday.plusDays(13), LocalTime.of(2, 30)),
                        Tuple.tuple(monday.plusDays(13), LocalTime.of(18, 0)));
    }

    /// 23:30 on Sunday in Brussels, and 00:30 on Monday an hour later. Both are Sunday in UTC.
    @Test
    void aNewWeekStartsAtMidnightInTheConfiguredZone() {
        var topic = topicRepository.save(topic(at(MONDAY, "18:00")));

        plannerAt(Clock.fixed(Instant.parse("2026-06-14T21:30:00Z"), TestClock.ZONE)).plan();
        assertThat(blocksOf(topic)).extracting(FocusBlock::day)
                .containsExactlyInAnyOrder(LocalDate.of(2026, 6, 8), LocalDate.of(2026, 6, 15));

        plannerAt(Clock.fixed(Instant.parse("2026-06-14T22:30:00Z"), TestClock.ZONE)).plan();
        assertThat(blocksOf(topic)).extracting(FocusBlock::day).contains(LocalDate.of(2026, 6, 22));
    }

    @Test
    void aPausedTopicGetsNoBlocks() {
        var topic = topicRepository.save(pausedTopic(at(MONDAY, "18:00")));

        plannerAt(TestClock.atNoonOn(LocalDate.of(2026, 5, 13))).plan();

        assertThat(blocksOf(topic)).isEmpty();
    }

    @Test
    void aClientReadsBothWeeksAsOneAnswer() {
        var topic = topicRepository.save(topic(at(MONDAY, "18:00"), labelled(SATURDAY, "Saturday afternoon", "13:30")));
        var hours = fixedHoursRepository.save(new FixedHours(
                UUID.randomUUID(), DayOfWeek.TUESDAY, LocalTime.of(9, 0), LocalTime.of(17, 30), "Work", 0));
        focusPlanner.plan();
        var monday = LocalDate.now(clock).with(TemporalAdjusters.previousOrSame(MONDAY));

        var body = client().get()
                .uri("/api/focus-weeks")
                .header("Authorization", getAuthorizationHeaderForUser())
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.monday").isEqualTo(monday.toString())
                .jsonPath("$.blocks[?(@.topicId=='%s')]".formatted(topic.id())).value(blocks ->
                        assertThat((List<?>) blocks).hasSize(4));

        body.jsonPath("$.topics[?(@.id=='%s')].context".formatted(topic.id())).isEqualTo("Piano")
                .jsonPath("$.topics[?(@.id=='%s')].shows".formatted(topic.id())).isEqualTo("CONTEXT")
                .jsonPath("$.fixedHours[?(@.id=='%s')].from".formatted(hours.id())).isEqualTo("09:00")
                .jsonPath("$.blocks[?(@.topicId=='%s' && @.day=='%s')].start".formatted(topic.id(), monday))
                .isEqualTo("18:00")
                .jsonPath("$.blocks[?(@.topicId=='%s' && @.day=='%s')].reminder"
                        .formatted(topic.id(), monday.plusDays(5)))
                .isEqualTo("13:30");
    }

    @Test
    void refusesAnUnauthenticatedRead() {
        client().get().uri("/api/focus-weeks").exchange().expectStatus().isUnauthorized();
    }

    private FocusPlanner plannerAt(Clock clock) {
        return new FocusPlanner(topicRepository, blockRepository, clock);
    }

    private List<FocusBlock> blocksOf(Topic topic) {
        return blockRepository.findByDayBetween(LocalDate.of(2020, 1, 1), LocalDate.of(2100, 1, 1)).stream()
                .filter(block -> block.topicId().equals(topic.id()))
                .toList();
    }

    private RestTestClient client() {
        return RestTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    private static Tuple tuple(String day, String start, String label, String reminder) {
        return Tuple.tuple(LocalDate.parse(day),
                start == null ? null : LocalTime.parse(start), label,
                reminder == null ? null : LocalTime.parse(reminder));
    }
}
