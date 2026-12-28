package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.dto.FocusWeeksDto;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;

@Service
@RequiredArgsConstructor
public class FocusWeeksService {

    private final TopicRepository topicRepository;
    private final FixedHoursRepository fixedHoursRepository;
    private final FocusBlockRepository blockRepository;
    private final Clock clock;

    /// Everything a client needs to show this week and next week without a connection.
    @Transactional(readOnly = true)
    public FocusWeeksDto thisWeekAndNext() {
        var weeks = PlannedWeeks.on(LocalDate.now(clock));
        return new FocusWeeksDto(
                weeks.monday(),
                topicRepository.findAllByOrderByPriority().stream().map(FocusWeeksDto.TopicDto::of).toList(),
                fixedHoursRepository.findAll().stream().map(FocusWeeksDto.FixedHoursDto::of).toList(),
                blockRepository.findByDayBetween(weeks.monday(), weeks.lastDay()).stream()
                        .map(FocusWeeksDto.BlockDto::of)
                        .toList());
    }
}
