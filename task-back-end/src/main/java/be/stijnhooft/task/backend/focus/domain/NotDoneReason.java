package be.stijnhooft.task.backend.focus.domain;

/// Why a block was not done. The user may also give no reason.
public enum NotDoneReason {

    FAMILY,

    SOMETHING_ELSE,

    NOT_IN_THE_MOOD,

    /// The block made room for them. The user cannot pick this one: it comes from the card on Focus.
    TASKS_DUE_TODAY
}
