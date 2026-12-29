package be.stijnhooft.task.backend.focus.domain;

/// Why a block was not done. The user may also give no reason.
public enum NotDoneReason {

    FAMILY,

    SOMETHING_ELSE,

    NOT_IN_THE_MOOD,

    /// The block made room for tasks that are due today. Only the card on Focus gives this reason.
    TASKS_DUE_TODAY
}
