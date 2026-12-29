package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.domain.WhenMissed;

import org.jspecify.annotations.Nullable;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class TopicMother {

    private TopicMother() {
    }

    static Topic topic(BlockDefinition... blocks) {
        return topic("Piano", true, blocks);
    }

    public static Topic topicNamed(String name, BlockDefinition... blocks) {
        return topic(name, true, blocks);
    }

    static Topic pausedTopic(BlockDefinition... blocks) {
        return topic("Piano", false, blocks);
    }

    static BlockDefinition at(DayOfWeek weekday, String start) {
        return new BlockDefinition(UUID.randomUUID(), weekday, 45, LocalTime.parse(start), null, null,
                BlockLinks.NONE);
    }

    static BlockDefinition labelled(DayOfWeek weekday, String label, @Nullable String reminder) {
        return new BlockDefinition(UUID.randomUUID(), weekday, 45, null, label,
                reminder == null ? null : LocalTime.parse(reminder), BlockLinks.NONE);
    }

    private static Topic topic(String name, boolean active, BlockDefinition... blocks) {
        return new Topic(UUID.randomUUID(), name, 1, active, false, WhenMissed.RESCHEDULE, Shows.CONTEXT, "Piano", true,
                List.of(), Set.of(blocks), 0);
    }
}
