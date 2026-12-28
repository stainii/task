package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.dto.FocusChangeDto;
import be.stijnhooft.task.backend.focus.dto.FocusWeeksDto;
import be.stijnhooft.task.backend.focus.repository.AllowedMomentRepository;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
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
    private final AllowedMomentRepository allowedMomentRepository;
    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;
    private final Clock clock;

    /// Everything a client needs to show this week and next week without a connection.
    @Transactional(readOnly = true)
    public FocusWeeksDto thisWeekAndNext() {
        var weeks = PlannedWeeks.on(LocalDate.now(clock));
        var blocks = blockRepository.findByDayBetween(weeks.monday(), weeks.lastDay());
        var changes = changeRepository.findByBlockIds(blocks.stream().map(FocusBlock::id).toList());
        return new FocusWeeksDto(
                weeks.monday(),
                topicRepository.findAllByOrderByPriority().stream().map(FocusWeeksDto.TopicDto::of).toList(),
                fixedHoursRepository.findAll().stream().map(FocusWeeksDto.FixedHoursDto::of).toList(),
                allowedMomentRepository.findAll().stream().map(FocusWeeksDto.AllowedMomentDto::of).toList(),
                blocks.stream().map(FocusWeeksDto.BlockDto::of).toList(),
                changes.stream().map(FocusChangeDto::of).toList());
    }
}
