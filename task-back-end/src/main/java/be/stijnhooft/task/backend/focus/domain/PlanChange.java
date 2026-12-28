package be.stijnhooft.task.backend.focus.domain;

import org.jspecify.annotations.Nullable;

/// What planning does to one block. It adds the block, removes it, or gives it another moment or length.
///
/// @param before null when the block is added
/// @param after  null when the block is removed
public record PlanChange(@Nullable FocusBlock before, @Nullable FocusBlock after) {
}
