package be.stijnhooft.task.backend.template.service;

import be.stijnhooft.task.backend.template.TemplateContexts;
import be.stijnhooft.task.backend.template.domain.TaskTemplate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TemplateContextsService implements TemplateContexts {

    private final TaskTemplateService taskTemplateService;

    @Override
    public Optional<String> contextOf(UUID templateId) {
        return taskTemplateService.findById(templateId).map(TaskTemplate::context);
    }

    @Override
    public void moveTo(UUID templateId, String context) {
        var existing = taskTemplateService.findOne(templateId);
        taskTemplateService.update(existing.withContext(context), existing);
    }
}
