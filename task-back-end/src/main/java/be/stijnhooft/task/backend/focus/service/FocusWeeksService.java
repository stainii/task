package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.dto.BaseWeekDto;
import be.stijnhooft.task.backend.focus.dto.FocusChangeDto;
import be.stijnhooft.task.backend.focus.dto.FocusWeeksDto;
import be.stijnhooft.task.backend.focus.repository.DayOffRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class FocusWeeksService {

    private final BaseWeekService baseWeekService;
    private final TopicRepository topicRepository;
    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;
    private final DayOffRepository dayOffRepository;
    private final Clock clock;

    /// Everything a client needs to show this week and next week without a connection.
    @Transactional(readOnly = true)
    public FocusWeeksDto thisWeekAndNext() {
        var weeks = PlannedWeeks.on(LocalDate.now(clock));
        var blocks = blockRepository.findByDayBetween(weeks.monday(), weeks.lastDay());
        var changes = changeRepository.findByBlockIds(blocks.stream().map(FocusBlock::id).toList());
        var baseWeek = baseWeekService.current();
        return new FocusWeeksDto(
                weeks.monday(),
                baseWeek.revision(),
                Stream.concat(baseWeek.topics().stream(), removedTopicsOf(blocks))
                        .map(BaseWeekDto.TopicDto::of).toList(),
                baseWeek.fixedHours().stream().map(BaseWeekDto.FixedHoursDto::of).toList(),
                baseWeek.allowedMoments().stream().map(BaseWeekDto.AllowedMomentDto::of).toList(),
                dayOffRepository.findByDayBetween(weeks.monday(), weeks.lastDay()).stream()
                        .map(FocusWeeksDto.DayOffDto::of).toList(),
                blocks.stream().map(FocusWeeksDto.BlockDto::of).toList(),
                changes.stream().map(FocusChangeDto::of).toList());
    }

    private Stream<Topic> removedTopicsOf(List<FocusBlock> blocks) {
        var topicIds = blocks.stream().map(FocusBlock::topicId).collect(Collectors.toSet());
        return topicRepository.findAllByOrderByPriority().stream()
                .filter(topic -> topic.removed() && topicIds.contains(topic.id()));
    }
}
