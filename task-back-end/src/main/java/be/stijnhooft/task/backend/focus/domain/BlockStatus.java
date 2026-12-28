package be.stijnhooft.task.backend.focus.domain;

public enum BlockStatus {

    OPEN,

    DONE,

    /// The user said so. An open block whose day is over is missed, which nothing stores.
    NOT_DONE
}
