package be.stijnhooft.task.backend.focus.domain;

/// What may happen to a block that was missed.
public enum WhenMissed {

    /// Offer a free moment in the same week.
    RESCHEDULE,

    /// Offer nothing.
    LAPSE
}
