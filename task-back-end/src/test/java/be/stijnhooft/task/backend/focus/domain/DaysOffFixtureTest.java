package be.stijnhooft.task.backend.focus.domain;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/// Runs `/focus-fixtures/days-off/` against the Java rules. The front-end runs the same files.
class DaysOffFixtureTest {

    private static final Path FIXTURES = Path.of("..", "focus-fixtures", "days-off");

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void thereAreFixturesToRun() throws IOException {
        assertThat(files()).isNotEmpty();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("files")
    void hidesTheBlocksInAnyOrderOfArrival(Path file) {
        var fixture = MAPPER.readValue(file, Fixture.class);
        var reversed = new ArrayList<>(fixture.changes());
        Collections.reverse(reversed);
        var planned = fixture.blocks().stream().map(DaysOffFixtureTest::planned).toList();

        assertThat(List.of(fixture.changes(), reversed))
                .as(fixture.rule())
                .allSatisfy(changes -> assertThat(BlockNow.of(planned, changes, fixture.daysOff()))
                        .filteredOn(BlockNow::hidden)
                        .extracting(now -> now.block().id())
                        .isEqualTo(fixture.hidden()));
    }

    private static List<Path> files() throws IOException {
        try (Stream<Path> files = Files.list(FIXTURES)) {
            return files.filter(file -> file.toString().endsWith(".json")).sorted().toList();
        }
    }

    private static FocusBlock planned(Planned block) {
        return new FocusBlock(block.id(), block.definitionId(), block.topicId(), block.day(), 45, block.start(),
                null, null);
    }

    record Fixture(String rule, List<Planned> blocks, List<DayOff> daysOff, List<FocusChange> changes,
                   List<UUID> hidden) {
    }

    record Planned(UUID id, UUID definitionId, UUID topicId, LocalDate day, LocalTime start) {
    }
}
