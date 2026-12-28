package be.stijnhooft.task.backend.focus.domain;

/// Which open tasks the blocks of a topic show.
public enum Shows {

    NONE,

    /// The tasks of one context.
    CONTEXT,

    /// Every task that belongs to no active topic. At most one topic shows these.
    REST
}
