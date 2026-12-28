package be.stijnhooft.task.backend.focus.controller;

import be.stijnhooft.task.backend.focus.dto.FocusWeeksDto;
import be.stijnhooft.task.backend.focus.service.FocusWeeksService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/focus-weeks")
@RequiredArgsConstructor
public class FocusWeeksController {

    private final FocusWeeksService focusWeeksService;

    @GetMapping
    public FocusWeeksDto thisWeekAndNext() {
        return focusWeeksService.thisWeekAndNext();
    }
}
