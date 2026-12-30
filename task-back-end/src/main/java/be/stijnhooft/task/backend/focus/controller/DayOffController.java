package be.stijnhooft.task.backend.focus.controller;

import be.stijnhooft.task.backend.focus.domain.DayOff;
import be.stijnhooft.task.backend.focus.dto.TurnDayOffDto;
import be.stijnhooft.task.backend.focus.service.DayOffService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.format.annotation.DateTimeFormat.ISO;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

/// Turns a day off and on again. There is no read here: a client gets the days off with its focus weeks.
@RestController
@RequestMapping("/api/days-off")
@RequiredArgsConstructor
public class DayOffController {

    private final DayOffService dayOffService;

    @PutMapping("/{day}")
    public void turnOff(
            @PathVariable @DateTimeFormat(iso = ISO.DATE) LocalDate day, @RequestBody @Valid TurnDayOffDto body) {
        dayOffService.turnOff(new DayOff(day, body.since()));
    }

    @DeleteMapping("/{day}")
    public void turnOn(@PathVariable @DateTimeFormat(iso = ISO.DATE) LocalDate day) {
        dayOffService.turnOn(day);
    }
}
