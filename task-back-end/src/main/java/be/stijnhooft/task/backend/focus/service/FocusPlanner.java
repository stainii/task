package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.BlockOutcome;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.domain.PlanChange;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.domain.WeekPlan;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/// Makes the blocks of this week and next week follow the base week. Doing it twice changes nothing.
@Slf4j
@Service
@RequiredArgsConstructor
public class FocusPlanner {

    private final TopicRepository topicRepository;
    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;
    private final Clock clock;

    @Transactional
    public void plan() {
        var now = LocalDateTime.now(clock);
        var weeks = PlannedWeeks.on(now.toLocalDate());
        // A change that arrives now waits for these locks. So a block cannot get one after this has looked.
        var planned = blockRepository.lockByDayBetween(weeks.monday(), weeks.lastDay());
        var changes = changesFor(topicRepository.findAll(), planned, now);
        changes.forEach(this::apply);
        if (!changes.isEmpty()) {
            log.info("Planned the weeks from {}: {} focus block(s) changed.", weeks.monday(), changes.size());
        }
    }

    /// What planning would do if these were the topics. It changes nothing.
    @Transactional(readOnly = true)
    public List<PlanChange> changesFor(List<Topic> topics) {
        var now = LocalDateTime.now(clock);
        var weeks = PlannedWeeks.on(now.toLocalDate());
        return changesFor(topics, blockRepository.findByDayBetween(weeks.monday(), weeks.lastDay()), now);
    }

    private List<PlanChange> changesFor(List<Topic> topics, List<FocusBlock> planned, LocalDateTime now) {
        var mondays = PlannedWeeks.on(now.toLocalDate()).mondays().toList();
        return WeekPlan.changes(topics, mondays, planned, touchedAmong(planned), now);
    }

    /// The blocks with a change that counts.
    private Set<UUID> touchedAmong(List<FocusBlock> blocks) {
        return changeRepository.findByBlockIds(blocks.stream().map(FocusBlock::id).toList()).stream()
                .collect(Collectors.groupingBy(FocusChange::blockId))
                .entrySet().stream()
                .filter(entry -> !BlockOutcome.thatCount(entry.getValue()).isEmpty())
                .map(entry -> entry.getKey())
                .collect(Collectors.toSet());
    }

    private void apply(PlanChange change) {
        var before = change.before();
        var after = change.after();
        if (before != null && after != null && before.id().equals(after.id())) {
            blockRepository.update(after);
            return;
        }
        if (before != null) {
            blockRepository.delete(before.id());
        }
        if (after != null) {
            blockRepository.addIfNew(after);
        }
    }
}
