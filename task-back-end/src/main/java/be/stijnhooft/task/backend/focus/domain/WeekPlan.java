package be.stijnhooft.task.backend.focus.domain;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/// Compares the blocks that are planned with the base week.
public final class WeekPlan {

    private WeekPlan() {
    }

    /// What must change so that the blocks of these weeks follow the topics again.
    ///
    /// A block that has started or that the user changed stays as it is. A block definition gives at most one
    /// block a week. So when that block stays, its definition adds no other one in that week.
    ///
    /// @param planned  the blocks of these weeks
    /// @param touched  the ids of the blocks that have a change that counts
    public static List<PlanChange> changes(
            List<Topic> topics, List<LocalDate> mondays, List<FocusBlock> planned, Set<UUID> touched,
            LocalDateTime now) {
        var before = planned.stream().collect(Collectors.groupingBy(Place::of, LinkedHashMap::new, Collectors.toList()));
        Map<Place, FocusBlock> after = new LinkedHashMap<>();
        for (var topic : topics) {
            for (var monday : mondays) {
                topic.blocksInWeekOf(monday).stream()
                        .filter(block -> !block.hasStartedAt(now))
                        .forEach(block -> after.put(Place.of(block), block));
            }
        }

        var changes = new ArrayList<PlanChange>();
        before.forEach((place, blocks) -> {
            var wanted = after.remove(place);
            if (blocks.stream().anyMatch(block -> block.hasStartedAt(now) || touched.contains(block.id()))) {
                return;
            }
            for (var block : blocks) {
                if (!block.equals(wanted)) {
                    changes.add(new PlanChange(block, wanted));
                }
                wanted = null;
            }
        });
        after.values().forEach(block -> changes.add(new PlanChange(null, block)));
        return changes;
    }

    private record Place(UUID definitionId, LocalDate monday) {

        static Place of(FocusBlock block) {
            return new Place(block.definitionId(), FocusBlock.mondayOf(block.day()));
        }
    }
}
