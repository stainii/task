package be.stijnhooft.task.backend.focus.controller;

import be.stijnhooft.task.backend.focus.dto.BaseWeekDto;
import be.stijnhooft.task.backend.focus.dto.PlanChangeDto;
import be.stijnhooft.task.backend.focus.service.BaseWeekService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/// Edits the base week. There is no read here: a client gets the base week with its focus weeks, so that it
/// can show it without a connection.
@RestController
@RequestMapping("/api/base-week")
@RequiredArgsConstructor
public class BaseWeekController {

    private final BaseWeekService baseWeekService;

    @PutMapping
    public void save(@RequestBody @Valid BaseWeekDto edited) {
        baseWeekService.save(edited.toDomain(), edited.revision());
    }

    /// What saving this would do to the blocks of this week and next week. It saves nothing.
    @PostMapping("/preview")
    public List<PlanChangeDto> preview(@RequestBody @Valid BaseWeekDto edited) {
        return baseWeekService.preview(edited.toDomain(), edited.revision()).stream().map(PlanChangeDto::of).toList();
    }
}
