package be.stijnhooft.task.backend.focus.baseweek;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.focus.domain.AllowedMoment;
import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.AllowedMomentRepository;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import static java.time.DayOfWeek.FRIDAY;
import static java.time.DayOfWeek.MONDAY;
import static java.time.DayOfWeek.SUNDAY;
import static java.time.DayOfWeek.THURSDAY;
import static java.time.DayOfWeek.WEDNESDAY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.tuple;

/// The loader asks whether there are topics at all, and the database is shared. So each test empties the
/// focus tables inside a transaction that is rolled back, and no other test sees it.
@SpringBootTest
@Transactional
class BaseWeekLoaderIntegrationTest extends AbstractIntegrationTestCases {

    private static final Path EXAMPLE = Path.of("base-week.example.json");

    @TempDir
    private Path folder;

    @Autowired
    private BaseWeekLoader loader;

    @Autowired
    private TopicRepository topicRepository;

    @Autowired
    private FixedHoursRepository fixedHoursRepository;

    @Autowired
    private AllowedMomentRepository allowedMomentRepository;

    @Autowired
    private FocusBlockRepository blockRepository;

    @Autowired
    private Clock clock;

    @Autowired
    private JdbcClient jdbcClient;

    @BeforeEach
    void startWithoutABaseWeek() {
        for (var table : List.of(
                "focus_change", "focus_allowed_moment", "focus_block", "focus_block_definition", "focus_topic", "focus_fixed_hours")) {
            jdbcClient.sql("DELETE FROM " + table).update();
        }
    }

    @Test
    void theExampleFileLoadsOnceAndASecondLoadIsRefused() {
        loader.load(EXAMPLE);

        var topics = topicRepository.findAllByOrderByPriority();
        assertThat(topics).extracting(Topic::name).containsExactly("Piano", "Running", "Chores");
        assertThat(topics).extracting(Topic::shows).containsExactly(Shows.CONTEXT, Shows.NONE, Shows.REST);
        assertThat(topics).allMatch(Topic::active);
        assertThat(fixedHoursRepository.count()).isEqualTo(4);
        assertThat(blocksPlannedNextWeek()).isEqualTo(7);
        assertThat(allowedMomentRepository.findAll())
                .extracting(AllowedMoment::weekday, AllowedMoment::startTime, AllowedMoment::topicId,
                        AllowedMoment::maxMinutes, AllowedMoment::costsFreeTime, AllowedMoment::duringFixedHours)
                .contains(
                        tuple(WEDNESDAY, LocalTime.of(11, 30), topics.get(1).id(), 40, false, true),
                        tuple(THURSDAY, LocalTime.of(20, 30), null, null, true, false))
                .hasSize(4);

        var friday = definitionOf(topics.getFirst(), FRIDAY);
        var monday = definitionOf(topics.get(1), MONDAY);
        var sunday = definitionOf(topics.get(1), SUNDAY);
        assertThat(monday.links()).isEqualTo(new BlockLinks(topics.get(2).id(), Set.of(), null));
        assertThat(sunday.links()).isEqualTo(new BlockLinks(null, Set.of(monday.id()), friday.id()));
        assertThat(friday.links()).isEqualTo(new BlockLinks(null, Set.of(), sunday.id()));

        assertThatIllegalStateException().isThrownBy(() -> loader.load(EXAMPLE));
        assertThat(topicRepository.findAllByOrderByPriority()).isEqualTo(topics);
        assertThat(fixedHoursRepository.count()).isEqualTo(4);
        assertThat(blocksPlannedNextWeek()).isEqualTo(7);
    }

    /// Each row breaks the example in one place. The message says where, and quotes nothing.
    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            "context": "Piano",                    |                                              | topics[0].contextWhereItBelongs
            "shows": "NONE"                        | "shows": "REST"                              | at most one topic
            "shows": "NONE"                        | "shows": "SOME"                              | line 17
            "givesWay": false                      | "givesway": false                            | line
            "minutes": 40, "start": "07:15"        | "start": "07:15"                             | topics[1].blocks[0].minutes
            "minutes": 40, "start": "07:15"        | "minutes": 40                                | topics[1].blocks[0].eitherStartOrLabel
            "minutes": 40, "start": "07:15"        | "minutes": 40, "start": "07:15", "label": "x" | topics[1].blocks[0].eitherStartOrLabel
            "minutes": 40, "start": "07:15"        | "minutes": 40, "start": "07:15", "reminder": "07:00" | topics[1].blocks[0].reminderOnlyWithLabel
            "minutes": 40, "start": "07:15"        | "minutes": 40, "start": "23:30"              | topics[1].blocks[0].withinOneDay
            "from": "10:00", "to": "12:30"         | "from": "12:30", "to": "10:00"               | fixedHours[2].inOrder
            "topic": "Running"                     | "topic": "Runing"                            | everyMomentForAKnownTopic
            "name": "Running"                      | "name": "Piano"                              | eachTopicNamedOnce
            "countsFor": "Chores"                  | "countsFor": "Choir"                         | everyLinkToAnotherOne
            "countsFor": "Chores"                  | "countsFor": "Running"                       | everyLinkToAnotherOne
            "standsInFor": ["Monday run"]          | "standsInFor": ["Tuesday run"]               | everyLinkToAnotherOne
            "standsInFor": ["Monday run"]          | "standsInFor": ["Sunday run"]                | everyLinkToAnotherOne
            "swapsWith": "Friday piano"            | "swapsWith": "Monday run"                    | everyPairMutual
            "name": "Monday run"                   | "name": "Friday piano"                       | eachBlockNamedOnce
            "maxMinutes": 40                       | "maxMinutes": 0                              | allowedMoments[0].maxMinutes
            """, quoteCharacter = '\'')
    void anUnusableFileIsRefusedWholeWithoutQuotingIt(String original, String broken, String where) throws IOException {
        var example = Files.readString(EXAMPLE);
        assertThat(example).contains(original);
        var file = Files.writeString(folder.resolve("base-week.json"),
                example.replaceFirst(Pattern.quote(original), broken == null ? "" : broken));

        assertThatIllegalArgumentException()
                .isThrownBy(() -> loader.load(file))
                .withMessageContaining(where)
                .withNoCause()
                .satisfies(refused -> assertThat(refused.getMessage()).doesNotContain("Piano", "Running", "Market"));

        assertThat(topicRepository.count()).isZero();
        assertThat(fixedHoursRepository.count()).isZero();
    }

    private static BlockDefinition definitionOf(Topic topic, DayOfWeek weekday) {
        return topic.blockDefinitions().stream()
                .filter(definition -> definition.weekday() == weekday)
                .findFirst().orElseThrow();
    }

    /// Of this week it plans only what is still to come, so that depends on the day the test runs.
    private int blocksPlannedNextWeek() {
        var monday = LocalDate.now(clock).with(TemporalAdjusters.next(DayOfWeek.MONDAY));
        return blockRepository.findByDayBetween(monday, monday.plusDays(6)).size();
    }
}
