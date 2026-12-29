package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.EveningReview;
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
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/// Answers what `notification` asks about the blocks as they are now.
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class BlockQueryService implements StartingBlocks, EveningReview {

    private final TopicRepository topicRepository;
    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;
    private final Clock clock;

    @Override
    public List<StartingBlock> openBlocksStartingIn(Instant after, Instant upTo) {
        // Whole weeks, because a block may have moved here from another day of its week.
        var first = PlannedWeeks.on(LocalDate.ofInstant(after, clock.getZone())).monday();
        var last = PlannedWeeks.on(LocalDate.ofInstant(upTo, clock.getZone())).lastDay();
        var starting = blocksBetween(first, last).stream()
                .filter(now -> startsIn(after, upTo, now))
                .toList();
        var names = topicNamesOf(starting);
        return starting.stream()
                .map(now -> new StartingBlock(nameOf(now, names), now.block().minutes()))
                .toList();
    }

    @Override
    public List<String> topicsToReviewOn(LocalDate day) {
        // The whole week, for the same reason.
        var monday = PlannedWeeks.on(day).monday();
        var asked = blocksBetween(monday, monday.plusDays(6)).stream()
                .filter(now -> now.block().isAskedAboutOn(day, now.outcome()))
                .sorted(Comparator.comparing(now -> now.start().orElseThrow()))
                .toList();
        var names = topicNamesOf(asked);
        return asked.stream().map(now -> nameOf(now, names)).distinct().toList();
    }

    /// Compares instants and not local times. So a block in the hour of a clock change starts once, also when
    /// that hour does not exist or happens twice.
    private boolean startsIn(Instant after, Instant upTo, BlockNow now) {
        return now.start()
                .map(start -> start.atZone(clock.getZone()).toInstant())
                .filter(start -> start.isAfter(after) && !start.isAfter(upTo))
                .isPresent();
    }

    /// The blocks that were planned on these days, with their changes applied.
    private List<BlockNow> blocksBetween(LocalDate first, LocalDate last) {
        var blocks = blockRepository.findByDayBetween(first, last);
        var changes = changeRepository.findByBlockIds(blocks.stream().map(FocusBlock::id).toList()).stream()
                .collect(Collectors.groupingBy(FocusChange::blockId));
        return blocks.stream()
                .map(block -> new BlockNow(block, BlockOutcome.after(changes.getOrDefault(block.id(), List.of()))))
                .toList();
    }

    private Map<UUID, String> topicNamesOf(List<BlockNow> blocks) {
        return topicRepository.findAllById(blocks.stream().map(now -> now.block().topicId()).distinct().toList())
                .stream()
                .collect(Collectors.toMap(Topic::id, Topic::name));
    }

    private static String nameOf(BlockNow now, Map<UUID, String> names) {
        return Objects.requireNonNull(names.get(now.block().topicId()));
    }

    private record BlockNow(FocusBlock block, BlockOutcome outcome) {

        Optional<LocalDateTime> start() {
            return block.startOrReminder(outcome);
        }
    }
}
