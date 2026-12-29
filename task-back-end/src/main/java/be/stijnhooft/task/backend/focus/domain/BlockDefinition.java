package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;
import org.springframework.data.annotation.Id;
import org.springframework.data.relational.core.mapping.Embedded;
import org.springframework.data.relational.core.mapping.Table;

import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;

/// One block of the base week. It has either a start time or a label such as "Saturday afternoon",
/// and only a label may have a reminder time.
@Table("focus_block_definition")
public record BlockDefinition(
        @Id UUID id,
        DayOfWeek weekday,
        int minutes,
        @Nullable LocalTime startTime,
        @Nullable String label,
        @Nullable LocalTime reminderTime,
        @Embedded.Empty BlockLinks links) {

    public BlockDefinition withLinks(BlockLinks links) {
        return new BlockDefinition(id, weekday, minutes, startTime, label, reminderTime, links);
    }

    FocusBlock blockInWeekOf(LocalDate monday, UUID topicId) {
        var day = monday.with(TemporalAdjusters.nextOrSame(weekday));
        return new FocusBlock(idOn(day), id, topicId, day, minutes, startTime, label, reminderTime);
    }

    /// Derived, so planning the same week again produces the same ids.
    private UUID idOn(LocalDate day) {
        return UUID.nameUUIDFromBytes((id + "/" + day).getBytes(StandardCharsets.UTF_8));
    }
}
