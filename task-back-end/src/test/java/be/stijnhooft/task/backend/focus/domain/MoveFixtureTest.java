package be.stijnhooft.task.backend.focus.domain;

import be.stijnhooft.task.backend.focus.exception.InvalidFocusChangeException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/// Runs `/focus-fixtures/moves/` against the Java rules. The front-end runs the same files.
class MoveFixtureTest {

    private static final Path FIXTURES = Path.of("..", "focus-fixtures", "moves");

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void thereAreFixturesToRun() throws IOException {
        assertThat(files()).isNotEmpty();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("files")
    void allowsOrRefusesTheMove(Path file) {
        var fixture = MAPPER.readValue(file, Fixture.class);
        var block = new FocusBlock(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                fixture.block().day(), fixture.block().minutes(), LocalTime.of(8, 0), null, null);
        var move = new FocusChange(UUID.randomUUID(), block.id(), Instant.EPOCH, null, null,
                fixture.to().day(), fixture.to().start(), null, null, null);

        if (fixture.allowed()) {
            assertThatCode(() -> block.checkMove(move)).as(fixture.rule()).doesNotThrowAnyException();
        } else {
            assertThatThrownBy(() -> block.checkMove(move)).as(fixture.rule())
                    .isInstanceOf(InvalidFocusChangeException.class);
        }
    }

    private static List<Path> files() throws IOException {
        try (Stream<Path> files = Files.list(FIXTURES)) {
            return files.filter(file -> file.toString().endsWith(".json")).sorted().toList();
        }
    }

    record Fixture(String rule, Planned block, Target to, boolean allowed) {
    }

    record Planned(LocalDate day, int minutes) {
    }

    record Target(LocalDate day, LocalTime start) {
    }
}
