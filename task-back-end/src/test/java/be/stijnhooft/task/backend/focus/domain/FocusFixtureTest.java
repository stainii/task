package be.stijnhooft.task.backend.focus.domain;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/// Runs `/focus-fixtures/` against the Java rules. The front-end runs the same files.
class FocusFixtureTest {

    private static final Path FIXTURES = Path.of("..", "focus-fixtures");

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

        assertThat(List.of(fixture.changes(), reversed, rotated))
                .as(fixture.rule())
                .allSatisfy(changes ->
                        assertThat(BlockStatus.after(changes)).isEqualTo(fixture.expected().status()));
    }

    private static List<Path> files() throws IOException {
        try (Stream<Path> files = Files.list(FIXTURES)) {
            return files.filter(file -> file.toString().endsWith(".json")).sorted().toList();
        }
    }

    record Fixture(String rule, List<FocusChange> changes, Expected expected) {
    }

    record Expected(BlockStatus status) {
    }
}
