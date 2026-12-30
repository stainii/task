package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.TestClock;
import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.DayOff;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.DayOffRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.modulith.test.ApplicationModuleTest;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static be.stijnhooft.task.backend.focus.TopicMother.at;
import static be.stijnhooft.task.backend.focus.TopicMother.labelled;
import static be.stijnhooft.task.backend.focus.TopicMother.topic;
import static java.time.DayOfWeek.FRIDAY;
import static java.time.DayOfWeek.MONDAY;
import static java.time.DayOfWeek.THURSDAY;
import static java.time.DayOfWeek.TUESDAY;
import static java.time.DayOfWeek.WEDNESDAY;
import static org.assertj.core.api.Assertions.assertThat;

/// An edit replaces the whole base week, so each test saves a week with only its own topics. That removes the
/// topics of the test before it, which has read what it needs by then.
///
/// The server runs on the real clock. So a test over HTTP looks at next week, which has never started. What an
/// edit does halfway through a week is tested on the planner, with a clock of its own.
@ApplicationModuleTest(extraIncludes = "config", webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BaseWeekEditIntegrationTest extends AbstractIntegrationTestCases {

    private static final JsonMapper JSON = JsonMapper.shared();

    /// A Wednesday at noon.
    private static final LocalDate MIDWEEK = LocalDate.of(2026, 5, 13);

    @LocalServerPort
    private int port;

    @Autowired
    private TopicRepository topicRepository;

    @Autowired
    private FocusBlockRepository blockRepository;

    @Autowired
    private FocusChangeRepository changeRepository;

    @Autowired
    private DayOffRepository dayOffRepository;

    @Autowired
    private Clock clock;

    @Test
    void aNewTopicWithABlockAppearsInTheWeeks() {
        var topic = aTopic("Piano", aDefinition("TUESDAY", "20:00"));
        var hours = JSON.createObjectNode().put("id", id()).put("weekday", "MONDAY")
                .put("from", "09:00").put("to", "17:30").put("name", "Work");
        var moment = JSON.createObjectNode().put("id", id()).put("weekday", "THURSDAY").put("start", "20:30")
                .put("topicId", idOf(topic)).put("maxMinutes", 60)
                .put("costsFreeTime", true).put("duringFixedHours", true);
        var week = aWeek(topic);
        week.withArray("fixedHours").add(hours);
        week.withArray("allowedMoments").add(moment);

        save(week).expectStatus().isOk();

        var weeks = weeks();
        assertThat(blocksNextWeek(topic)).extracting(block -> block.get("start").asString()).containsExactly("20:00");
        assertThat(topicsNow()).containsExactly(topic);
        assertThat(weeks.get("fixedHours")).containsExactly(hours);
        assertThat(weeks.get("allowedMoments")).containsExactly(moment);
    }

    @Test
    void aSaveDoesNotTurnADayOnAgain() {
        var dayOff = new DayOff(nextMonday(), Instant.EPOCH);
        dayOffRepository.addIfNew(dayOff);

        save(aWeek(aTopic("Piano", aDefinition("MONDAY", "20:00")))).expectStatus().isOk();

        assertThat(dayOffRepository.findByDayBetween(nextMonday(), nextMonday())).containsExactly(dayOff);
        dayOffRepository.delete(nextMonday());
    }

    @Test
    void everyFieldOfATopicChangesAndOverlappingBlocksAreAccepted() {
        var topic = aTopic("Piano", aDefinition("TUESDAY", "20:00"));
        save(aWeek(topic)).expectStatus().isOk();

        topic.put("name", "Music").put("shows", "CONTEXT").put("context", "Music").put("whenMissed", "LAPSE")
                .put("givesWay", true);
        var overlapping = aTopic("Running", aDefinition("TUESDAY", "20:15"));
        save(aWeek(topic, overlapping)).expectStatus().isOk();

        assertThat(topicsNow()).containsExactly(topic, overlapping);
        assertThat(blocksNextWeek(topic)).hasSize(1);
        assertThat(blocksNextWeek(overlapping)).hasSize(1);
    }

    @Test
    void ideasAreAddedAndRemovedAndKeepTheirOrder() {
        var topic = aTopic("Piano");
        topic.set("ideas", JSON.createArrayNode().add("Scales").add("A new song"));
        save(aWeek(topic)).expectStatus().isOk();
        assertThat(topicsNow()).containsExactly(topic);

        topic.set("ideas", JSON.createArrayNode().add("A new song"));
        save(aWeek(topic)).expectStatus().isOk();
        assertThat(topicsNow()).containsExactly(topic);

        topic.set("ideas", JSON.createArrayNode().add(" "));
        save(aWeek(topic)).expectStatus().isBadRequest();
    }

    /// The links come from the file with the first week, and the app only shows them.
    @Test
    void anEditKeepsTheLinksBetweenBlocksAndCannotChangeThem() {
        var run = aDefinition("SUNDAY", "10:00");
        var practice = aDefinition("FRIDAY", "20:00");
        var running = aTopic("Running", run);
        var piano = aTopic("Piano", practice);
        save(aWeek(running, piano)).expectStatus().isOk();
        link(run, piano, practice);

        run.put("minutes", 90);
        save(aWeek(running, piano)).expectStatus().isOk();
        run.set("links", links(piano, practice));
        assertThat(topicsNow()).containsExactly(running, piano);

        practice.set("links", links(running, run));
        save(aWeek(running, piano)).expectStatus().isOk();
        practice.set("links", links(null, null));
        assertThat(topicsNow()).containsExactly(running, piano);
    }

    @Test
    void aLinkGoesWithWhatItNames() {
        var run = aDefinition("SUNDAY", "10:00");
        var practice = aDefinition("FRIDAY", "20:00");
        var running = aTopic("Running", run);
        var piano = aTopic("Piano", practice);
        save(aWeek(running, piano)).expectStatus().isOk();
        link(run, piano, practice);

        piano.set("definitions", JSON.createArrayNode());
        save(aWeek(running, piano)).expectStatus().isOk();
        run.set("links", links(piano, null));
        assertThat(topicsNow()).containsExactly(running, piano);

        save(aWeek(running)).expectStatus().isOk();
        run.set("links", links(null, null));
        assertThat(topicsNow()).containsExactly(running);
    }

    @Test
    void theOrderOfTheTopicsIsTheirPriority() {
        var piano = aTopic("Piano");
        var running = aTopic("Running");
        save(aWeek(piano, running)).expectStatus().isOk();

        save(aWeek(running, piano)).expectStatus().isOk();

        assertThat(topicsNow()).containsExactly(running, piano);
    }

    @Test
    void aTopicIsPausedAndResumed() {
        var topic = aTopic("Piano", aDefinition("TUESDAY", "20:00"));
        save(aWeek(topic)).expectStatus().isOk();

        topic.put("active", false);
        save(aWeek(topic)).expectStatus().isOk();
        assertThat(blocksNextWeek(topic)).isEmpty();
        assertThat(topicsNow()).containsExactly(topic);

        topic.put("active", true);
        save(aWeek(topic)).expectStatus().isOk();
        assertThat(blocksNextWeek(topic)).hasSize(1);
    }

    @Test
    void aRemovedTopicStaysWithTheBlocksItHad() {
        var topic = aTopic("Piano", aDefinition("TUESDAY", "20:00"), aDefinition("FRIDAY", "20:00"));
        save(aWeek(topic)).expectStatus().isOk();
        var done = blocksNextWeek(topic).getFirst().get("id").asString();
        changeRepository.addIfNew(done(UUID.fromString(done)));

        save(aWeek()).expectStatus().isOk();

        assertThat(blocksNextWeek(topic)).extracting(block -> block.get("id").asString()).containsExactly(done);
        assertThat(sentTopic(topic)).singleElement().satisfies(removed -> {
            assertThat(removed.get("id").asString()).isEqualTo(idOf(topic));
            assertThat(removed.get("removed").asBoolean()).isTrue();
            assertThat(removed.get("active").asBoolean()).isFalse();
        });
    }

    @Test
    void aRemovedTopicWithoutBlocksIsNoLongerSent() {
        var topic = aTopic("Piano");
        save(aWeek(topic)).expectStatus().isOk();

        save(aWeek()).expectStatus().isOk();

        assertThat(sentTopic(topic)).isEmpty();
    }

    @Test
    void aSecondTopicThatShowsTheRestIsRefused() {
        var chores = aTopic("Chores").put("shows", "REST");
        save(aWeek(chores)).expectStatus().isOk();

        save(aWeek(chores, aTopic("Admin").put("shows", "REST"))).expectStatus().isBadRequest();

        assertThat(topicsNow()).containsExactly(chores);
    }

    /// The database allows only one at a time, so the order in which the topics are stored matters.
    @Test
    void anotherTopicTakesOverTheRest() {
        var chores = aTopic("Chores").put("shows", "REST");
        var admin = aTopic("Admin");
        save(aWeek(chores, admin)).expectStatus().isOk();

        chores.put("shows", "NONE");
        admin.put("shows", "REST");
        save(aWeek(admin, chores)).expectStatus().isOk();

        var garden = aTopic("Garden").put("shows", "REST");
        save(aWeek(garden, chores)).expectStatus().isOk();
        assertThat(topicsNow()).containsExactly(garden, chores);
    }

    @Test
    void anEditOfAnOlderBaseWeekIsRefused() {
        var topic = aTopic("Piano");
        save(aWeek(topic)).expectStatus().isOk();
        var older = aWeek(topic);
        var newer = aWeek(topic);
        newer.withArray("fixedHours").add(JSON.createObjectNode().put("id", id()).put("weekday", "MONDAY")
                .put("from", "09:00").put("to", "17:30").put("name", "Work"));
        save(newer).expectStatus().isOk();

        save(older).expectStatus().isEqualTo(409);
        preview(older).expectStatus().isEqualTo(409);

        assertThat(weeks().get("fixedHours")).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource({
            "topics,         name,       ''",
            "topics,         context,    Piano",
            "definitions,    start,      ",
            "definitions,    label,      Tuesday evening",
            "definitions,    reminder,   19:00",
            "definitions,    minutes,    241",
            "definitions,    minutes,    0",
            "fixedHours,     to,         09:00",
            "fixedHours,     name,       ' '",
            "allowedMoments, start,      ",
            "allowedMoments, topicId,    00000000-0000-0000-0000-000000000001",
            "allowedMoments, maxMinutes, 0"})
    void anUnusableBaseWeekIsRefused(String part, String field, String value) {
        var definition = aDefinition("TUESDAY", "20:00");
        var hours = JSON.createObjectNode().put("id", id()).put("weekday", "MONDAY")
                .put("from", "09:00").put("to", "17:30").put("name", "Work");
        var moment = JSON.createObjectNode().put("id", id()).put("weekday", "THURSDAY").put("start", "20:30")
                .put("costsFreeTime", true).put("duringFixedHours", false);
        var topic = aTopic("Piano", definition);
        var broken = switch (part) {
            case "topics" -> topic;
            case "definitions" -> definition;
            case "fixedHours" -> hours;
            default -> moment;
        };
        broken.put(field, value);
        var week = JSON.createObjectNode().put("revision", weeks().get("revision").asString());
        week.set("topics", JSON.createArrayNode().add(topic));
        week.set("fixedHours", JSON.createArrayNode().add(hours));
        week.set("allowedMoments", JSON.createArrayNode().add(moment));

        save(week).expectStatus().isBadRequest();
    }

    @Test
    void thePreviewSaysWhatChangesAndSavesNothing() {
        var moved = aDefinition("TUESDAY", "20:00");
        var removed = aDefinition("FRIDAY", "20:00");
        var topic = aTopic("Piano", moved, removed);
        save(aWeek(topic)).expectStatus().isOk();
        var before = weeks();

        moved.put("weekday", "WEDNESDAY");
        var added = aDefinition("SUNDAY", "10:00");
        topic.set("definitions", JSON.createArrayNode().add(moved).add(added));
        var changes = nodes(preview(aWeek(topic)));

        assertThat(changes.stream().filter(this::isNextWeek).map(this::inWords))
                .containsExactlyInAnyOrder("TUESDAY -> WEDNESDAY", "FRIDAY -> nothing", "nothing -> SUNDAY");
        assertThat(weeks()).isEqualTo(before);
    }

    @Test
    void refusesAnUnauthenticatedEdit() {
        client().put().uri("/api/base-week").contentType(MediaType.APPLICATION_JSON).body(aWeek())
                .exchange().expectStatus().isUnauthorized();
        client().post().uri("/api/base-week/preview").contentType(MediaType.APPLICATION_JSON).body(aWeek())
                .exchange().expectStatus().isUnauthorized();
    }

    @Test
    void anEditHalfwayLeavesPastAndChangedBlocksAlone() {
        var past = at(MONDAY, "18:00");
        var started = at(WEDNESDAY, "12:00");
        var moved = at(THURSDAY, "18:00");
        var open = at(FRIDAY, "18:00");
        var topic = planned(past, started, moved, open);
        var movedBlock = blockOf(topic, THURSDAY);
        changeRepository.addIfNew(new FocusChange(UUID.randomUUID(), movedBlock.id(), Instant.EPOCH, null, null,
                LocalDate.of(2026, 5, 16), LocalTime.of(10, 0), null, null, null));
        var before = thisWeek(topic);

        edit(topic, later(past), later(started), later(moved), later(open));

        assertThat(thisWeek(topic)).filteredOn(block -> !block.definitionId().equals(open.id()))
                .containsExactlyInAnyOrderElementsOf(
                        before.stream().filter(block -> !block.definitionId().equals(open.id())).toList());
        assertThat(blockOf(topic, FRIDAY).startTime()).isEqualTo(LocalTime.of(21, 0));
        assertThat(nextWeek(topic)).hasSize(4).allMatch(block -> LocalTime.of(21, 0).equals(block.startTime()));
    }

    /// Its block of this week is over, so another one on Friday would make two in one week.
    @Test
    void aBlockThatGetsAnotherWeekdayComesOnceAWeek() {
        var definition = at(MONDAY, "18:00");
        var topic = planned(definition);

        edit(topic, new BlockDefinition(definition.id(), FRIDAY, 45, LocalTime.of(18, 0), null, null,
                BlockLinks.NONE));

        assertThat(thisWeek(topic)).extracting(FocusBlock::day).containsExactly(LocalDate.of(2026, 5, 11));
        assertThat(nextWeek(topic)).extracting(FocusBlock::day).containsExactly(LocalDate.of(2026, 5, 22));
    }

    @Test
    void aBlockThatWouldBeOverAlreadyIsNotAdded() {
        var topic = planned();

        edit(topic, at(TUESDAY, "18:00"), at(WEDNESDAY, "11:59"), at(WEDNESDAY, "12:01"),
                labelled(WEDNESDAY, "Wednesday morning", "09:00"));

        assertThat(thisWeek(topic)).extracting(FocusBlock::startTime)
                .containsExactlyInAnyOrder(LocalTime.of(12, 1), null);
        assertThat(nextWeek(topic)).hasSize(4);
    }

    @Test
    void aChangeThatWasUndoneDoesNotHoldABlock() {
        var topic = planned(at(FRIDAY, "18:00"));
        var block = blockOf(topic, FRIDAY);
        var done = done(block.id());
        changeRepository.addIfNew(done);
        changeRepository.addIfNew(new FocusChange(UUID.randomUUID(), block.id(), Instant.EPOCH.plusSeconds(5), null,
                null, null, null, null, null, done.id()));

        edit(topic);

        assertThat(thisWeek(topic)).isEmpty();
    }

    /// Both blocks of the one change stay, also when only the other one has the change.
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void aBlockThatAChangeOfAnotherOneNamesStaysUntilThatIsUndone(boolean swap) {
        var topic = planned(at(THURSDAY, "18:00"), at(FRIDAY, "18:00"));
        var before = thisWeek(topic);
        var changed = blockOf(topic, THURSDAY).id();
        var named = blockOf(topic, FRIDAY).id();
        var change = swap
                ? new FocusChange(UUID.randomUUID(), changed, Instant.EPOCH, null, null, null, null, null, named, null)
                : new FocusChange(UUID.randomUUID(), changed, Instant.EPOCH, BlockStatus.DONE, null, null, null, named,
                        null, null);
        changeRepository.addIfNew(change);

        edit(topic);
        assertThat(thisWeek(topic)).containsExactlyInAnyOrderElementsOf(before);

        changeRepository.addIfNew(new FocusChange(UUID.randomUUID(), changed, Instant.EPOCH.plusSeconds(5), null,
                null, null, null, null, null, change.id()));
        plannerAt(MIDWEEK.atTime(LocalTime.NOON)).plan();
        assertThat(thisWeek(topic)).isEmpty();
    }

    /// There is no edit for this in the app, so it goes around it.
    private void link(JsonNode from, JsonNode countsFor, JsonNode other) {
        var id = UUID.fromString(idOf(from));
        var otherId = UUID.fromString(idOf(other));
        var topic = topicRepository.findAll().stream()
                .filter(candidate -> candidate.blockDefinitions().stream().anyMatch(block -> block.id().equals(id)))
                .findFirst().orElseThrow();
        var links = new BlockLinks(UUID.fromString(idOf(countsFor)), Set.of(otherId), otherId);
        topicRepository.save(topic.withBlockDefinitions(topic.blockDefinitions().stream()
                .map(block -> block.id().equals(id) ? block.withLinks(links) : block)
                .collect(Collectors.toSet())));
    }

    private Topic planned(BlockDefinition... definitions) {
        var topic = topicRepository.save(topic(definitions));
        plannerAt(MIDWEEK.with(MONDAY).atTime(LocalTime.NOON)).plan();
        return topic;
    }

    /// Saves these definitions on Wednesday at noon.
    private void edit(Topic topic, BlockDefinition... definitions) {
        topicRepository.save(new Topic(topic.id(), topic.name(), topic.priority(), true, false, topic.whenMissed(),
                topic.shows(), topic.context(), topic.givesWay(), topic.ideas(), Set.of(definitions),
                topic.version()));
        plannerAt(MIDWEEK.atTime(LocalTime.NOON)).plan();
    }

    private static BlockDefinition later(BlockDefinition definition) {
        return new BlockDefinition(definition.id(), definition.weekday(), 45, LocalTime.of(21, 0), null, null,
                BlockLinks.NONE);
    }

    private static FocusChange done(UUID blockId) {
        return new FocusChange(UUID.randomUUID(), blockId, Instant.EPOCH, BlockStatus.DONE, null, null, null, null, null,
                null);
    }

    private FocusPlanner plannerAt(LocalDateTime now) {
        return new FocusPlanner(topicRepository, blockRepository, changeRepository,
                Clock.fixed(now.atZone(TestClock.ZONE).toInstant(), TestClock.ZONE));
    }

    private FocusBlock blockOf(Topic topic, DayOfWeek weekday) {
        return thisWeek(topic).stream().filter(block -> block.day().getDayOfWeek() == weekday).findFirst().orElseThrow();
    }

    private List<FocusBlock> thisWeek(Topic topic) {
        return blocksOf(topic, MIDWEEK.with(MONDAY));
    }

    private List<FocusBlock> nextWeek(Topic topic) {
        return blocksOf(topic, MIDWEEK.with(MONDAY).plusWeeks(1));
    }

    private List<FocusBlock> blocksOf(Topic topic, LocalDate monday) {
        return blockRepository.findByDayBetween(monday, monday.plusDays(6)).stream()
                .filter(block -> block.topicId().equals(topic.id()))
                .toList();
    }

    /// An edit of the base week the server has now.
    private ObjectNode aWeek(ObjectNode... topics) {
        var week = JSON.createObjectNode().put("revision", weeks().get("revision").asString());
        week.set("topics", arrayOf(topics));
        week.set("fixedHours", JSON.createArrayNode());
        week.set("allowedMoments", JSON.createArrayNode());
        return week;
    }

    private static ObjectNode aTopic(String name, ObjectNode... definitions) {
        var topic = JSON.createObjectNode().put("id", id()).put("name", name).put("active", true)
                .put("removed", false).put("whenMissed", "RESCHEDULE").put("shows", "NONE")
                .putNull("context").put("givesWay", false);
        topic.set("ideas", JSON.createArrayNode());
        topic.set("definitions", arrayOf(definitions));
        return topic;
    }

    private static ObjectNode aDefinition(String weekday, String start) {
        var definition = JSON.createObjectNode().put("id", id()).put("weekday", weekday).put("minutes", 45)
                .put("start", start).putNull("label").putNull("reminder");
        definition.set("links", links(null, null));
        return definition;
    }

    /// Links as the server sends them.
    private static ObjectNode links(@Nullable JsonNode countsFor, @Nullable JsonNode other) {
        var links = JSON.createObjectNode().put("countsFor", countsFor == null ? null : idOf(countsFor));
        links.set("standsInFor", other == null ? JSON.createArrayNode() : JSON.createArrayNode().add(idOf(other)));
        return links.put("swapsWith", other == null ? null : idOf(other));
    }

    private static ArrayNode arrayOf(ObjectNode... nodes) {
        return JSON.createArrayNode().addAll(Arrays.asList(nodes));
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static String idOf(JsonNode node) {
        return node.get("id").asString();
    }

    /// Without the removed ones, which may be of another test.
    private List<JsonNode> topicsNow() {
        return weeks().get("topics").valueStream().filter(topic -> !topic.get("removed").asBoolean()).toList();
    }

    private List<JsonNode> sentTopic(JsonNode topic) {
        return weeks().get("topics").valueStream().filter(sent -> idOf(sent).equals(idOf(topic))).toList();
    }

    private List<JsonNode> blocksNextWeek(JsonNode topic) {
        return weeks().get("blocks").valueStream()
                .filter(block -> block.get("topicId").asString().equals(idOf(topic)))
                .filter(block -> !LocalDate.parse(block.get("day").asString()).isBefore(nextMonday()))
                .toList();
    }

    private LocalDate nextMonday() {
        return LocalDate.now(clock).with(TemporalAdjusters.next(MONDAY));
    }

    private boolean isNextWeek(JsonNode change) {
        var block = change.get("before").isNull() ? change.get("after") : change.get("before");
        return !LocalDate.parse(block.get("day").asString()).isBefore(nextMonday());
    }

    private String inWords(JsonNode change) {
        return weekdayOf(change.get("before")) + " -> " + weekdayOf(change.get("after"));
    }

    private static String weekdayOf(JsonNode block) {
        return block.isNull() ? "nothing" : LocalDate.parse(block.get("day").asString()).getDayOfWeek().name();
    }

    private RestTestClient.ResponseSpec save(JsonNode week) {
        return client().put().uri("/api/base-week")
                .header("Authorization", getAuthorizationHeaderForUser())
                .contentType(MediaType.APPLICATION_JSON).body(week).exchange();
    }

    private RestTestClient.ResponseSpec preview(JsonNode week) {
        return client().post().uri("/api/base-week/preview")
                .header("Authorization", getAuthorizationHeaderForUser())
                .contentType(MediaType.APPLICATION_JSON).body(week).exchange();
    }

    private JsonNode weeks() {
        return read(client().get().uri("/api/focus-weeks")
                .header("Authorization", getAuthorizationHeaderForUser()).exchange());
    }

    private static List<JsonNode> nodes(RestTestClient.ResponseSpec response) {
        return read(response).valueStream().toList();
    }

    private static JsonNode read(RestTestClient.ResponseSpec response) {
        return JSON.readTree(response.expectStatus().isOk().expectBody(String.class).returnResult().getResponseBody());
    }

    private RestTestClient client() {
        return RestTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }
}
