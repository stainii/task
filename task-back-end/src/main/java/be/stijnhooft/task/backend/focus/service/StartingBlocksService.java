package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.StartingBlock;
import be.stijnhooft.task.backend.focus.StartingBlocks;
import be.stijnhooft.task.backend.focus.domain.BlockOutcome;
import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class StartingBlocksService implements StartingBlocks {

    private final TopicRepository topicRepository;
    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;
    private final Clock clock;

    @Override
    public List<StartingBlock> openBlocksStartingIn(Instant after, Instant upTo) {
        // Whole weeks, because a block may have moved here from another day of its week.
        var first = PlannedWeeks.on(LocalDate.ofInstant(after, clock.getZone())).monday();
        var last = PlannedWeeks.on(LocalDate.ofInstant(upTo, clock.getZone())).lastDay();
        var blocks = blockRepository.findByDayBetween(first, last);
        var changes = changeRepository.findByBlockIds(blocks.stream().map(FocusBlock::id).toList()).stream()
                .collect(Collectors.groupingBy(FocusChange::blockId));

        var starting = blocks.stream()
                .filter(block -> startsIn(after, upTo, block, changes.getOrDefault(block.id(), List.of())))
                .toList();
        var names = topicRepository.findAllById(starting.stream().map(FocusBlock::topicId).distinct().toList()).stream()
                .collect(Collectors.toMap(Topic::id, Topic::name));
        return starting.stream()
                .map(block -> new StartingBlock(Objects.requireNonNull(names.get(block.topicId())), block.minutes()))
                .toList();
    }

    /// Compares instants and not local times. So a block in the hour of a clock change starts once, also when
    /// that hour does not exist or happens twice.
    private boolean startsIn(Instant after, Instant upTo, FocusBlock block, List<FocusChange> changes) {
        return block.asksForAttentionAt(BlockOutcome.after(changes))
                .map(start -> start.atZone(clock.getZone()).toInstant())
                .filter(start -> start.isAfter(after) && !start.isAfter(upTo))
                .isPresent();
    }
}
