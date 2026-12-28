package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.Set;
import java.util.UUID;

final class TopicMother {

    private TopicMother() {
    }

    static Topic topic(BlockDefinition... blocks) {
        return topic(true, blocks);
    }

    static Topic pausedTopic(BlockDefinition... blocks) {
        return topic(false, blocks);
    }

    static BlockDefinition at(DayOfWeek weekday, String start) {
        return new BlockDefinition(UUID.randomUUID(), weekday, 45, LocalTime.parse(start), null, null);
    }

    static BlockDefinition labelled(DayOfWeek weekday, String label, String reminder) {
        return new BlockDefinition(UUID.randomUUID(), weekday, 45, null, label, LocalTime.parse(reminder));
    }

    private static Topic topic(boolean active, BlockDefinition... blocks) {
        return new Topic(UUID.randomUUID(), "Piano", 1, active, false, WhenMissed.RESCHEDULE, Shows.CONTEXT, "Piano", true,
                Set.of(blocks), 0);
    }
}
