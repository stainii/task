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
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/// Runs `/focus-fixtures/review/` against the Java rules. The front-end runs the same files.
class ReviewFixtureTest {

    private static final Path FIXTURES = Path.of("..", "focus-fixtures", "review");

    /// The ids that the changes in the files have for the block and for another one of its week.
    private static final UUID ASKED_ABOUT = UUID.fromString("00000000-0000-4000-8000-0000000000aa");
    private static final UUID ANOTHER = UUID.fromString("00000000-0000-4000-8000-0000000000bb");

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void thereAreFixturesToRun() throws IOException {
        assertThat(files()).isNotEmpty();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("files")
    void asksAboutTheBlockOrNot(Path file) {
        var fixture = MAPPER.readValue(file, Fixture.class);
        var planned = fixture.block();
        var block = new FocusBlock(ASKED_ABOUT, UUID.randomUUID(), UUID.randomUUID(), planned.day(),
                planned.minutes(), planned.start(), planned.label(), planned.reminder());

        var another = new FocusBlock(ANOTHER, UUID.randomUUID(), UUID.randomUUID(), planned.day(), 60, null, "Monday",
                null);
        var now = BlockNow.of(List.of(block, another), fixture.changes(), List.of()).getFirst();

        assertThat(now.block().isAskedAboutOn(fixture.evening(), now.outcome()))
                .as(fixture.rule())
                .isEqualTo(fixture.askedAbout());
    }

    private static List<Path> files() throws IOException {
        try (Stream<Path> files = Files.list(FIXTURES)) {
            return files.filter(file -> file.toString().endsWith(".json")).sorted().toList();
        }
    }

    record Fixture(String rule, LocalDate evening, Planned block, List<FocusChange> changes, boolean askedAbout) {
    }

    record Planned(LocalDate day, int minutes, @Nullable LocalTime start, @Nullable String label,
                   @Nullable LocalTime reminder) {
    }
}
