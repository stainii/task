package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;

/// Creates the blocks of this week and next week from the base week. Doing it twice adds nothing.
@Slf4j
@Service
@RequiredArgsConstructor
public class FocusPlanner {

    private final TopicRepository topicRepository;
    private final FocusBlockRepository blockRepository;
    private final Clock clock;

    @Transactional
    public void plan() {
        var weeks = PlannedWeeks.on(LocalDate.now(clock));
        var added = topicRepository.findAll().stream()
                .flatMap(topic -> weeks.mondays().flatMap(monday -> topic.blocksInWeekOf(monday).stream()))
                .filter(blockRepository::addIfNew)
                .count();
        if (added > 0) {
            log.info("Planned {} focus block(s) for the weeks from {}.", added, weeks.monday());
        }
    }
}
