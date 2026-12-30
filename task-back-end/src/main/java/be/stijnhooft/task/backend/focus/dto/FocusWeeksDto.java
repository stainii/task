package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.DayOff;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import com.fasterxml.jackson.annotation.JsonFormat;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/// This week and next week, as one answer. The client replaces what it held.
///
/// @param monday the first day of the two weeks, so a client can tell when what it holds is too old
/// @param revision which base week this is. An edit names the one it started from
/// @param topics highest priority first. A removed one comes last, and only while these weeks have a block of it
/// @param daysOff those of these two weeks. The client works out which blocks they hide
/// @param changes every change to the blocks above. The client applies them, so a block has no status here
public record FocusWeeksDto(
        LocalDate monday,
        UUID revision,
        List<BaseWeekDto.TopicDto> topics,
        List<BaseWeekDto.FixedHoursDto> fixedHours,
        List<BaseWeekDto.AllowedMomentDto> allowedMoments,
        List<DayOffDto> daysOff,
        List<BlockDto> blocks,
        List<FocusChangeDto> changes) {

    public record DayOffDto(LocalDate day, Instant since) {

        public static DayOffDto of(DayOff dayOff) {
            return new DayOffDto(dayOff.day(), dayOff.since());
        }
    }

    public record BlockDto(
            UUID id,
            UUID definitionId,
            UUID topicId,
            LocalDate day,
            int minutes,
            @JsonFormat(pattern = BaseWeekDto.HOUR_AND_MINUTE) @Nullable LocalTime start,
            @Nullable String label,
            @JsonFormat(pattern = BaseWeekDto.HOUR_AND_MINUTE) @Nullable LocalTime reminder) {

        public static BlockDto of(FocusBlock block) {
            return new BlockDto(block.id(), block.definitionId(), block.topicId(), block.day(), block.minutes(),
                    block.startTime(), block.label(), block.reminderTime());
        }
    }
}
