package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.TestClock;
import be.stijnhooft.task.backend.focus.domain.AllowedMoment;
import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockOutcome;
import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.DayOff;
import be.stijnhooft.task.backend.focus.domain.FixedHours;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.NotDoneReason;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.AllowedMomentRepository;
import be.stijnhooft.task.backend.focus.repository.DayOffRepository;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import org.assertj.core.groups.Tuple;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.modulith.test.ApplicationModuleTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;

import static be.stijnhooft.task.backend.focus.TopicMother.at;
import static be.stijnhooft.task.backend.focus.TopicMother.labelled;
import static be.stijnhooft.task.backend.focus.TopicMother.pausedTopic;
import static be.stijnhooft.task.backend.focus.TopicMother.topic;
import static be.stijnhooft.task.backend.focus.TopicMother.topicNamed;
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
    private AllowedMomentRepository allowedMomentRepository;

    @Autowired
    private FocusBlockRepository blockRepository;

    @Autowired
    private FocusChangeRepository changeRepository;

    @Autowired
    private DayOffRepository dayOffRepository;

    @Autowired
    private StartingBlocks startingBlocks;

    @Autowired
    private EveningReview eveningReview;

    @Autowired
    private Clock clock;

    @Test
    void plansThisWeekAndNextWeekAndNothingMoreTheSecondTime() {
        var topic = topicRepository.save(topic(at(MONDAY, "18:00"), labelled(SATURDAY, "Saturday afternoon", "13:30")));
        var monday = TestClock.atNoonOn(LocalDate.of(2026, 5, 11));

        plannerAt(monday).plan();
        var planned = blocksOf(topic);
        plannerAt(monday).plan();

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

        plannerAt(TestClock.atNoonOn(LocalDate.of(2026, 6, 8))).plan();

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
        var moment = allowedMomentRepository.save(new AllowedMoment(
                UUID.randomUUID(), DayOfWeek.THURSDAY, LocalTime.of(20, 30), topic.id(), 60, true, false, 0));
        var monday = thisMonday();
        plannerAt(TestClock.atNoonOn(monday)).plan();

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
                .jsonPath("$.allowedMoments[?(@.id=='%s')].weekday".formatted(moment.id())).isEqualTo("THURSDAY")
                .jsonPath("$.allowedMoments[?(@.id=='%s')].start".formatted(moment.id())).isEqualTo("20:30")
                .jsonPath("$.allowedMoments[?(@.id=='%s')].topicId".formatted(moment.id()))
                .isEqualTo(topic.id().toString())
                .jsonPath("$.allowedMoments[?(@.id=='%s')].maxMinutes".formatted(moment.id())).isEqualTo(60)
                .jsonPath("$.allowedMoments[?(@.id=='%s')].costsFreeTime".formatted(moment.id())).isEqualTo(true)
                .jsonPath("$.allowedMoments[?(@.id=='%s')].duringFixedHours".formatted(moment.id())).isEqualTo(false)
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

    @Test
    void aBlockIsTickedOffAndUndone() {
        var block = plannedBlock();
        var done = change(block.id(), "DONE", null);

        send(done).expectStatus().isOk();
        assertThat(statusOf(block)).isEqualTo(BlockStatus.DONE);
        weeks().jsonPath(changesOf(block) + ".id").isEqualTo(done.get("id").toString())
                .jsonPath(changesOf(block) + ".status").isEqualTo("DONE")
                .jsonPath(changesOf(block) + ".dateTime").isEqualTo("2026-05-13T18:00:00.123Z");

        send(change(block.id(), null, done.get("id"))).expectStatus().isOk();
        assertThat(statusOf(block)).isEqualTo(BlockStatus.OPEN);
    }

    @Test
    void aBlockIsReopened() {
        var block = plannedBlock();
        send(change(block.id(), "DONE", null)).expectStatus().isOk();

        var reopened = change(block.id(), "OPEN", null);
        reopened.put("dateTime", "2026-05-13T19:00:00Z");
        send(reopened).expectStatus().isOk();

        assertThat(statusOf(block)).isEqualTo(BlockStatus.OPEN);
    }

    @ParameterizedTest
    @EnumSource(NotDoneReason.class)
    void everyReasonIsStored(NotDoneReason reason) {
        var block = plannedBlock();

        send(with(change(block.id(), "NOT_DONE", null), "reason", reason)).expectStatus().isOk();

        assertThat(outcomeOf(block).reason()).isEqualTo(reason);
    }

    @Test
    void aBlockIsNotDoneForAReasonAndThenMoved() {
        var block = plannedBlock();
        var skipped = change(block.id(), "NOT_DONE", null);
        skipped.put("reason", "FAMILY");
        send(skipped).expectStatus().isOk();
        assertThat(outcomeOf(block)).isEqualTo(
                new BlockOutcome(BlockStatus.NOT_DONE, NotDoneReason.FAMILY, null, null, null));

        var sunday = block.day().plusDays(6);
        var moved = move(block, sunday, "20:30");
        moved.put("status", "OPEN");
        moved.put("dateTime", "2026-05-13T19:00:00Z");
        send(moved).expectStatus().isOk();

        assertThat(outcomeOf(block)).isEqualTo(
                new BlockOutcome(BlockStatus.OPEN, null, sunday, LocalTime.of(20, 30), null));
        weeks().jsonPath(changesOf(block) + ".reason").value(reasons ->
                        assertThat(reasons.toString()).contains("FAMILY"))
                .jsonPath("$.changes[?(@.id=='%s')].day".formatted(moved.get("id"))).isEqualTo(sunday.toString())
                .jsonPath("$.changes[?(@.id=='%s')].start".formatted(moved.get("id"))).isEqualTo("20:30");
    }

    /// The block is planned on a Monday, and lasts 45 minutes.
    @ParameterizedTest
    @CsvSource({
            "-1, 18:00, 400",
            " 0, 23:15, 200",
            " 0, 23:16, 400",
            " 6, 18:00, 200",
            " 7, 18:00, 400"})
    void aBlockStaysInItsWeekAndEndsBeforeMidnight(int daysLater, String start, int status) {
        var block = plannedBlock();

        send(move(block, block.day().plusDays(daysLater), start)).expectStatus().isEqualTo(status);

        assertThat(changeRepository.findByBlockIds(List.of(block.id()))).hasSize(status == 200 ? 1 : 0);
    }

    /// The answer to the first attempt got lost, so the client sends it again.
    @Test
    void aRepeatedChangeHasNoEffect() {
        var block = plannedBlock();
        var done = change(block.id(), "DONE", null);
        send(done).expectStatus().isOk();
        send(change(block.id(), null, done.get("id"))).expectStatus().isOk();

        send(done).expectStatus().isOk();

        assertThat(statusOf(block)).isEqualTo(BlockStatus.OPEN);
        assertThat(changeRepository.findByBlockIds(List.of(block.id()))).hasSize(2);
    }

    @Test
    void aChangeOnAnUnknownBlockIsNotFound() {
        send(change(UUID.randomUUID(), "DONE", null)).expectStatus().isNotFound();
    }

    @Test
    void aChangeThatCannotBeAppliedIsRefused() {
        var block = plannedBlock();
        var withoutTime = change(block.id(), "DONE", null);
        withoutTime.remove("dateTime");

        send(change(block.id(), null, null)).expectStatus().isBadRequest();
        send(change(block.id(), "DONE", UUID.randomUUID())).expectStatus().isBadRequest();
        send(change(block.id(), "SOMETHING_ELSE", null)).expectStatus().isBadRequest();
        send(with(change(block.id(), "DONE", null), "reason", "FAMILY")).expectStatus().isBadRequest();
        send(with(change(block.id(), "NOT_DONE", null), "reason", "BORED")).expectStatus().isBadRequest();
        send(with(change(block.id(), null, null), "day", block.day())).expectStatus().isBadRequest();
        send(with(change(block.id(), null, null), "start", "18:00")).expectStatus().isBadRequest();
        send(with(move(block, block.day(), "18:00"), "voids", UUID.randomUUID())).expectStatus().isBadRequest();
        send(withoutTime).expectStatus().isBadRequest();
        send(change(block.id(), "REPLACED", null)).expectStatus().isBadRequest();
        send(with(change(block.id(), "OPEN", null), "replaces", UUID.randomUUID())).expectStatus().isBadRequest();

        assertThat(changeRepository.findByBlockIds(List.of(block.id()))).isEmpty();
    }

    @Test
    void refusesAnUnauthenticatedChange() {
        client().post().uri("/api/focus-changes")
                .contentType(MediaType.APPLICATION_JSON)
                .body(change(plannedBlock().id(), "DONE", null))
                .exchange().expectStatus().isUnauthorized();
    }

    /// 18:00 is 17:00 UTC in winter and 16:00 UTC in summer.
    @ParameterizedTest
    @CsvSource({"2026-02-02, 2026-02-02T17:00:00Z", "2026-07-06, 2026-07-06T16:00:00Z"})
    void anOpenBlockStartsAtItsOwnLocalTime(LocalDate monday, Instant start) {
        var topic = plannedTopic(monday, at(MONDAY, "18:00"));

        assertThat(startingAt(start, topic)).containsExactly(new StartingBlock(topic.name(), 45));
        assertThat(startingAt(start.minusSeconds(60), topic)).isEmpty();
        assertThat(startingAt(start.plusSeconds(60), topic)).isEmpty();
    }

    /// On the first Sunday 02:30 does not exist, and on the second it happens twice.
    @ParameterizedTest
    @CsvSource({"2026-03-23, 2026-03-28T23:00:00Z", "2026-10-19, 2026-10-24T22:00:00Z"})
    void aBlockInTheHourOfAClockChangeStartsOnce(LocalDate monday, Instant midnight) {
        var topic = plannedTopic(monday, at(SUNDAY, "02:30"));

        var starts = IntStream.rangeClosed(1, 6 * 60)
                .mapToObj(minute -> startingAt(midnight.plusSeconds(minute * 60L), topic))
                .flatMap(List::stream);

        assertThat(starts).hasSize(1);
    }

    @Test
    void aBlockWithoutATimeStartsAtItsReminderOrNever() {
        var monday = LocalDate.of(2026, 2, 2);
        var reminded = plannedTopic(monday, labelled(SATURDAY, "Saturday afternoon", "13:30"));
        var silent = plannedTopic(monday, labelled(SATURDAY, "Saturday afternoon", null));

        assertThat(startingAt(Instant.parse("2026-02-07T12:30:00Z"), reminded)).hasSize(1);
        assertThat(startingBlocks.openBlocksStartingIn(
                Instant.parse("2026-02-01T23:00:00Z"), Instant.parse("2026-02-08T23:00:00Z")))
                .extracting(StartingBlock::topic)
                .contains(reminded.name())
                .doesNotContain(silent.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"DONE", "NOT_DONE"})
    void aBlockThatIsNoLongerOpenDoesNotStart(String status) {
        var topic = plannedTopic(LocalDate.of(2026, 2, 2), at(MONDAY, "18:00"));
        var start = Instant.parse("2026-02-02T17:00:00Z");
        var closed = change(blocksOf(topic).getFirst().id(), status, null);

        send(closed).expectStatus().isOk();
        assertThat(startingAt(start, topic)).isEmpty();

        send(change(blocksOf(topic).getFirst().id(), null, closed.get("id"))).expectStatus().isOk();
        assertThat(startingAt(start, topic)).hasSize(1);
    }

    /// The block of 18:00 starts and is asked about, until the one of 07:15 counts for it.
    @Test
    void aReplacedBlockDoesNotStartAndIsNotAskedAboutUntilThatIsUndone() {
        var monday = LocalDate.of(2026, 3, 9);
        var replaced = plannedTopic(monday, at(MONDAY, "18:00"));
        var other = plannedTopic(monday, at(MONDAY, "07:15"));
        var start = Instant.parse("2026-03-09T17:00:00Z");
        var block = blocksOf(replaced).getFirst();
        var done = with(change(blocksOf(other).getFirst().id(), "DONE", null), "replaces", block.id());

        send(done).expectStatus().isOk();
        assertThat(startingAt(start, replaced)).isEmpty();
        assertThat(eveningReview.topicsToReviewOn(monday)).doesNotContain(replaced.name(), other.name());
        assertThat(changeRepository.findByBlockIds(List.of((UUID) done.get("blockId"))).getFirst().replaces())
                .isEqualTo(block.id());

        send(change((UUID) done.get("blockId"), null, done.get("id"))).expectStatus().isOk();
        assertThat(startingAt(start, replaced)).hasSize(1);
        assertThat(eveningReview.topicsToReviewOn(monday)).contains(replaced.name(), other.name());
    }

    @Test
    void aSwappedPairStartsWithEachOthersTopicForThisWeekOnly() {
        var monday = LocalDate.of(2026, 3, 16);
        var early = plannedTopic(monday, at(MONDAY, "18:00"));
        var late = plannedTopic(monday, at(SUNDAY, "18:00"));
        var first = Instant.parse("2026-03-16T17:00:00Z");
        var second = Instant.parse("2026-03-22T17:00:00Z");
        var swap = with(change(firstBlockOf(early).id(), null, null), "swapsWith", firstBlockOf(late).id());

        send(swap).expectStatus().isOk();
        assertThat(startingAt(first, late)).hasSize(1);
        assertThat(startingAt(first, early)).isEmpty();
        assertThat(startingAt(second, early)).hasSize(1);
        assertThat(startingAt(Instant.parse("2026-03-23T17:00:00Z"), early)).hasSize(1);

        send(change(firstBlockOf(early).id(), null, swap.get("id"))).expectStatus().isOk();
        assertThat(startingAt(first, early)).hasSize(1);
        assertThat(startingAt(second, late)).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"replaces", "swapsWith"})
    void aChangeNamesOnlyAnotherBlockOfTheSameWeek(String field) {
        var topic = plannedTopic(LocalDate.of(2026, 3, 9), at(MONDAY, "07:15"), at(MONDAY, "18:00"));
        var blocks = blocksOf(topic).stream().sorted(Comparator.comparing(FocusBlock::day)).toList();
        var block = blocks.getFirst().id();
        var status = field.equals("replaces") ? "DONE" : null;

        send(with(change(block, status, null), field, block)).expectStatus().isBadRequest();
        send(with(change(block, status, null), field, blocks.getLast().id())).expectStatus().isBadRequest();
        send(with(change(block, status, null), field, UUID.randomUUID())).expectStatus().isNotFound();
        assertThat(changeRepository.findByBlockIds(List.of(block))).isEmpty();

        var sent = with(change(block, status, null), field, blocks.get(1).id());
        send(sent).expectStatus().isOk();
        assertThat(changeRepository.findByBlockIds(List.of(block))).hasSize(1);
    }

    @Test
    void aMovedBlockStartsAtItsNewTimeOnly() {
        var topic = plannedTopic(LocalDate.of(2026, 2, 2),
                at(MONDAY, "18:00"), labelled(SATURDAY, "Saturday afternoon", "13:30"));
        for (var block : blocksOf(topic)) {
            if (block.day().isBefore(LocalDate.of(2026, 2, 9))) {
                send(move(block, LocalDate.of(2026, 2, 8), "20:30")).expectStatus().isOk();
            }
        }

        assertThat(startingAt(Instant.parse("2026-02-02T17:00:00Z"), topic)).isEmpty();
        assertThat(startingAt(Instant.parse("2026-02-07T12:30:00Z"), topic)).isEmpty();
        assertThat(startingAt(Instant.parse("2026-02-08T19:30:00Z"), topic)).hasSize(2);
    }

    /// Which blocks count is in `/focus-fixtures/review/`. This is about finding them, and naming their topics.
    @Test
    void theReviewNamesEachTopicOnceInTheOrderOfTheDay() {
        var monday = LocalDate.of(2026, 2, 16);
        var late = plannedTopic(monday, at(MONDAY, "19:00"));
        var early = plannedTopic(monday, at(MONDAY, "07:15"), at(MONDAY, "20:00"));
        var movedHere = plannedTopic(monday, at(SUNDAY, "18:00"));
        send(move(blocksOf(movedHere).getFirst(), monday, "12:00")).expectStatus().isOk();
        var closed = plannedTopic(monday, at(MONDAY, "18:00"));
        send(change(blocksOf(closed).getFirst().id(), "DONE", null)).expectStatus().isOk();

        assertThat(eveningReview.topicsToReviewOn(monday))
                .filteredOn(name -> List.of(late.name(), early.name(), movedHere.name(), closed.name()).contains(name))
                .containsExactly(early.name(), movedHere.name(), late.name());
    }

    /// Three blocks at 18:00 on Monday: one was planned there, and two were moved there from Sunday. The day was turned
    /// off between the two moves. Which blocks a day off hides is in `/focus-fixtures/days-off/`. This is about the
    /// push and the review.
    @Test
    void aHiddenBlockDoesNotStartAndIsNotAskedAboutUntilTheDayIsOnAgain() {
        var monday = LocalDate.of(2026, 4, 13);
        var planned = plannedTopic(monday, at(MONDAY, "18:00"));
        var movedBefore = plannedTopic(monday, at(SUNDAY, "12:00"));
        var movedAfter = plannedTopic(monday, at(SUNDAY, "12:00"));
        var start = Instant.parse("2026-04-13T16:00:00Z");
        dayOffRepository.addIfNew(new DayOff(monday, Instant.parse("2026-05-13T18:00:01Z")));
        send(move(firstBlockOf(movedBefore), monday, "18:00")).expectStatus().isOk();
        send(with(move(firstBlockOf(movedAfter), monday, "18:00"), "dateTime", "2026-05-13T18:00:02Z"))
                .expectStatus().isOk();

        assertThat(startingAt(start, planned)).isEmpty();
        assertThat(startingAt(start, movedBefore)).isEmpty();
        assertThat(startingAt(start, movedAfter)).hasSize(1);
        assertThat(eveningReview.topicsToReviewOn(monday))
                .contains(movedAfter.name())
                .doesNotContain(planned.name(), movedBefore.name());

        dayOffRepository.delete(monday);
        assertThat(startingAt(start, planned)).hasSize(1);
        assertThat(startingAt(start, movedBefore)).hasSize(1);
        assertThat(eveningReview.topicsToReviewOn(monday)).contains(planned.name(), movedBefore.name());
    }

    /// Planning leaves the day off alone, and turning it on again brings the block back with its changes.
    @Test
    void aDayStaysOffUntilItIsTurnedOnAndKeepsItsBlocks() {
        var block = plannedBlock();
        var day = block.day();
        send(change(block.id(), "NOT_DONE", null)).expectStatus().isOk();

        turnOff(day, "2026-05-13T18:00:00.123Z").expectStatus().isOk();
        turnOff(day, "2026-05-14T18:00:00Z").expectStatus().isOk();
        plannerAt(TestClock.atNoonOn(thisMonday())).plan();
        weeks().jsonPath(dayOff(day) + ".since").isEqualTo("2026-05-13T18:00:00.123Z")
                .jsonPath("$.blocks[?(@.id=='%s')]".formatted(block.id())).isNotEmpty();

        turnOn(day).expectStatus().isOk();
        turnOn(day).expectStatus().isOk();
        weeks().jsonPath(dayOff(day)).isEmpty()
                .jsonPath(changesOf(block) + ".status").isEqualTo("NOT_DONE");

        turnOff(day, "2026-05-15T18:00:00Z").expectStatus().isOk();
        weeks().jsonPath(dayOff(day) + ".since").isEqualTo("2026-05-15T18:00:00Z");
        turnOn(day).expectStatus().isOk();
    }

    /// From the Monday of this week to the Sunday of the next.
    @ParameterizedTest
    @CsvSource({"-1, 400", "0, 200", "13, 200", "14, 400"})
    void onlyADayOfTheseTwoWeeksIsTurnedOff(int daysAfterMonday, int status) {
        var day = thisMonday().plusDays(daysAfterMonday);

        turnOff(day, "2026-05-13T18:00:00Z").expectStatus().isEqualTo(status);

        assertThat(dayOffRepository.findByDayBetween(day, day)).hasSize(status == 200 ? 1 : 0);
        turnOn(day).expectStatus().isOk();
    }

    @Test
    void refusesADayOffWithoutAMomentOrAUser() {
        turnOff(thisMonday(), null).expectStatus().isBadRequest();
        client().delete().uri("/api/days-off/" + thisMonday()).exchange().expectStatus().isUnauthorized();
    }

    /// The blocks of this topic that start in the minute up to and including this moment.
    private List<StartingBlock> startingAt(Instant moment, Topic topic) {
        return startingBlocks.openBlocksStartingIn(moment.minusSeconds(60), moment).stream()
                .filter(block -> block.topic().equals(topic.name()))
                .toList();
    }

    /// A topic with a name of its own, because a starting block has no id.
    private Topic plannedTopic(LocalDate monday, BlockDefinition... blocks) {
        var topic = topicRepository.save(topicNamed("Piano " + UUID.randomUUID(), blocks));
        plannerAt(Clock.fixed(monday.atStartOfDay(TestClock.ZONE).toInstant(), TestClock.ZONE)).plan();
        return topic;
    }

    private FocusBlock firstBlockOf(Topic topic) {
        return blocksOf(topic).stream().min(Comparator.comparing(FocusBlock::day)).orElseThrow();
    }

    private FocusBlock plannedBlock() {
        var topic = topicRepository.save(topic(at(MONDAY, "18:00")));
        plannerAt(TestClock.atNoonOn(thisMonday())).plan();
        return blocksOf(topic).getFirst();
    }

    private BlockStatus statusOf(FocusBlock block) {
        return outcomeOf(block).status();
    }

    private BlockOutcome outcomeOf(FocusBlock block) {
        return BlockOutcome.after(changeRepository.findByBlockIds(List.of(block.id())));
    }

    private static Map<String, Object> move(FocusBlock block, LocalDate day, String start) {
        return with(with(change(block.id(), null, null), "day", day), "start", start);
    }

    private static Map<String, Object> with(Map<String, Object> change, String field, Object value) {
        change.put(field, value);
        return change;
    }

    private static Map<String, Object> change(UUID blockId, String status, Object voids) {
        var change = new HashMap<String, Object>();
        change.put("id", UUID.randomUUID());
        change.put("blockId", blockId);
        change.put("dateTime", voids == null ? "2026-05-13T18:00:00.123Z" : "2026-05-13T18:00:05Z");
        change.put("status", status);
        change.put("voids", voids);
        return change;
    }

    private RestTestClient.ResponseSpec send(Map<String, Object> change) {
        return client().post()
                .uri("/api/focus-changes")
                .header("Authorization", getAuthorizationHeaderForUser())
                .contentType(MediaType.APPLICATION_JSON)
                .body(change)
                .exchange();
    }

    private RestTestClient.ResponseSpec turnOff(LocalDate day, String since) {
        var body = new HashMap<String, Object>();
        body.put("since", since);
        return client().put()
                .uri("/api/days-off/" + day)
                .header("Authorization", getAuthorizationHeaderForUser())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .exchange();
    }

    private RestTestClient.ResponseSpec turnOn(LocalDate day) {
        return client().delete()
                .uri("/api/days-off/" + day)
                .header("Authorization", getAuthorizationHeaderForUser())
                .exchange();
    }

    private static String dayOff(LocalDate day) {
        return "$.daysOff[?(@.day=='%s')]".formatted(day);
    }

    private RestTestClient.BodyContentSpec weeks() {
        return client().get()
                .uri("/api/focus-weeks")
                .header("Authorization", getAuthorizationHeaderForUser())
                .exchange()
                .expectStatus().isOk()
                .expectBody();
    }

    private static String changesOf(FocusBlock block) {
        return "$.changes[?(@.blockId=='%s')]".formatted(block.id());
    }

    private LocalDate thisMonday() {
        return LocalDate.now(clock).with(TemporalAdjusters.previousOrSame(MONDAY));
    }

    private FocusPlanner plannerAt(Clock clock) {
        return new FocusPlanner(topicRepository, blockRepository, changeRepository, clock);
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
