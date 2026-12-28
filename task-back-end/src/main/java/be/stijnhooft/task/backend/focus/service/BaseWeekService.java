package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.BaseWeek;
import be.stijnhooft.task.backend.focus.domain.PlanChange;
import be.stijnhooft.task.backend.focus.domain.Shows;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.exception.StaleBaseWeekException;
import be.stijnhooft.task.backend.focus.repository.AllowedMomentRepository;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class BaseWeekService {

    private final TopicRepository topicRepository;
    private final FixedHoursRepository fixedHoursRepository;
    private final AllowedMomentRepository allowedMomentRepository;
    private final FocusPlanner focusPlanner;

    /// Highest priority first.
    @Transactional(readOnly = true)
    public BaseWeek current() {
        return new BaseWeek(
                topicRepository.findAllByOrderByPriority().stream().filter(topic -> !topic.removed()).toList(),
                fixedHoursRepository.findAll(),
                allowedMomentRepository.findAll());
    }

    /// What saving this edit would do to the blocks of this week and next week.
    ///
    /// @throws StaleBaseWeekException when the base week is not the one the edit started from
    @Transactional(readOnly = true)
    public List<PlanChange> preview(BaseWeek edited, UUID startedFrom) {
        checkRevision(startedFrom);
        return focusPlanner.changesFor(edited.topics());
    }

    /// Replaces the base week, and plans again. A topic that is no longer there is removed.
    ///
    /// @throws StaleBaseWeekException when the base week is not the one the edit started from
    @Transactional
    public void save(BaseWeek edited, UUID startedFrom) {
        checkRevision(startedFrom);

        var stored = topicRepository.findAll().stream().collect(Collectors.toMap(Topic::id, Function.identity()));
        var kept = edited.topics().stream().map(Topic::id).collect(Collectors.toSet());
        var removed = stored.values().stream()
                .filter(topic -> !topic.removed() && !kept.contains(topic.id()))
                .map(Topic::remove);
        var topics = edited.topics().stream()
                .map(topic -> stored.containsKey(topic.id())
                        ? topic.withVersion(stored.get(topic.id()).version())
                        : topic);
        // The topic that showed the rest gives up its place before another one takes it.
        var inOrder = Stream.concat(removed, topics)
                .sorted((a, b) -> Boolean.compare(takesTheRest(a), takesTheRest(b)))
                .toList();
        try {
            topicRepository.saveAll(inOrder);
        } catch (OptimisticLockingFailureException _) {
            // Another device saved after the check above.
            throw new StaleBaseWeekException();
        }

        allowedMomentRepository.deleteAll();
        allowedMomentRepository.saveAll(edited.allowedMoments());
        fixedHoursRepository.deleteAll();
        fixedHoursRepository.saveAll(edited.fixedHours());

        focusPlanner.plan();
    }

    private static boolean takesTheRest(Topic topic) {
        return topic.shows() == Shows.REST && !topic.removed();
    }

    private void checkRevision(UUID startedFrom) {
        if (!current().revision().equals(startedFrom)) {
            throw new StaleBaseWeekException();
        }
    }
}
