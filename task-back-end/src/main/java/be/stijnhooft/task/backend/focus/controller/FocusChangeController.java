package be.stijnhooft.task.backend.focus.controller;

import be.stijnhooft.task.backend.focus.dto.FocusChangeDto;
import be.stijnhooft.task.backend.focus.service.FocusChangeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/// The only way a client changes a block. The status code decides what its queue does next: `400` and
/// `404` drop the change and show it, and anything else waits (ADR-0023).
@RestController
@RequestMapping("/api/focus-changes")
@RequiredArgsConstructor
public class FocusChangeController {

    private final FocusChangeService focusChangeService;

    @PostMapping
    public void change(@RequestBody @Valid FocusChangeDto change) {
        focusChangeService.accept(change.toDomain());
    }
}
