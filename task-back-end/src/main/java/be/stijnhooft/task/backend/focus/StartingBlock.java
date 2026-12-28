package be.stijnhooft.task.backend.focus;

/// A block that starts, in the words a notification needs. A block has no name of its own, so it goes by its
/// topic.
public record StartingBlock(String topic, int minutes) {
}
