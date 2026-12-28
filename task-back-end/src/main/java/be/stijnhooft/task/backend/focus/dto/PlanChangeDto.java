package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.PlanChange;
import org.jspecify.annotations.Nullable;

/// What an edit of the base week would do to one block of this week or next week.
///
/// @param before null when the block is added
/// @param after  null when the block is removed
public record PlanChangeDto(FocusWeeksDto.@Nullable BlockDto before, FocusWeeksDto.@Nullable BlockDto after) {

    public static PlanChangeDto of(PlanChange change) {
        return new PlanChangeDto(
                change.before() == null ? null : FocusWeeksDto.BlockDto.of(change.before()),
                change.after() == null ? null : FocusWeeksDto.BlockDto.of(change.after()));
    }
}
