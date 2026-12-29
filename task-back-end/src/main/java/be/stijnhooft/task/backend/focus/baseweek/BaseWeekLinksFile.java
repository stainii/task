package be.stijnhooft.task.backend.focus.baseweek;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

/// The file with links for a base week that is loaded already. `task-back-end/base-week-links.example.json` shows
/// its shape.
record BaseWeekLinksFile(@NotNull List<@NotNull @Valid LinkEntry> links) {

    /// @param countsFor   the name of another topic
    /// @param standsInFor the blocks it may replace
    /// @param swapsWith   the other block of the pair. Only one of the two has to say so
    record LinkEntry(
            @NotNull @Valid BlockEntry block,
            @Nullable String countsFor,
            @Nullable List<@NotNull @Valid BlockEntry> standsInFor,
            @Nullable @Valid BlockEntry swapsWith) {

        List<BlockEntry> standIns() {
            return standsInFor == null ? List.of() : standsInFor;
        }
    }

    /// A block of the base week, by its topic and its moment.
    record BlockEntry(
            @NotNull String topic,
            @NotNull DayOfWeek weekday,
            @Nullable LocalTime start,
            @Nullable String label) {
    }
}
