package be.stijnhooft.task.backend.focus.domain;

public enum BlockStatus {

    OPEN,

    DONE,

    /// The user said so. An open block whose day is over is missed, which nothing stores.
    NOT_DONE,

    /// Another block counted for it, so it counts as done. No change sets this: it follows from the change on that
    /// other block.
    REPLACED
}
