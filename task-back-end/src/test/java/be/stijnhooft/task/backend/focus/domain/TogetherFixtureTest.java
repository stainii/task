package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;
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
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/// Runs `/focus-fixtures/together/` against the Java rules. The front-end runs the same files.
class TogetherFixtureTest {

    private static final Path FIXTURES = Path.of("..", "focus-fixtures", "together");

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void thereAreFixturesToRun() throws IOException {
        assertThat(files()).isNotEmpty();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("files")
    void appliesTheChangesInAnyOrderOfArrival(Path file) {
        var fixture = MAPPER.readValue(file, Fixture.class);
        var reversed = new ArrayList<>(fixture.changes());
        Collections.reverse(reversed);
        var rotated = new ArrayList<>(fixture.changes());
        Collections.rotate(rotated, 1);

        var planned = fixture.blocks().stream().map(TogetherFixtureTest::planned).toList();

        assertThat(List.of(fixture.changes(), reversed, rotated))
                .as(fixture.rule())
                .allSatisfy(changes -> assertThat(BlockNow.of(planned, changes, List.of()))
                        .extracting(TogetherFixtureTest::seen)
                        .isEqualTo(fixture.expected()));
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

    private static Expected seen(BlockNow now) {
        var block = now.block();
        var outcome = now.outcome();
        return new Expected(block.id(), outcome.status(), outcome.reason(), block.definitionId(), block.topicId(),
                Objects.requireNonNullElse(outcome.day(), block.day()),
                Objects.requireNonNullElse(outcome.start(), Objects.requireNonNull(block.startTime())));
    }

    record Fixture(String rule, List<Planned> blocks, List<FocusChange> changes, List<Expected> expected) {
    }

    record Planned(UUID id, UUID definitionId, UUID topicId, LocalDate day, LocalTime start) {
    }

    record Expected(UUID id, BlockStatus status, @Nullable NotDoneReason reason, UUID definitionId, UUID topicId,
                    LocalDate day, LocalTime start) {
    }
}
