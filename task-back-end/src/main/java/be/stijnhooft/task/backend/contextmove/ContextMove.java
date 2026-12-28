package be.stijnhooft.task.backend.contextmove;

import be.stijnhooft.task.backend.task.TaskContexts;
import be.stijnhooft.task.backend.template.TemplateContexts;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/// Compares the approved list with what is stored, and applies the difference.
///
/// What already has its new context is not written again, so a run that stopped halfway is finished
/// by running it once more.
@Service
@RequiredArgsConstructor
class ContextMove {

    private final TaskContexts taskContexts;
    private final TemplateContexts templateContexts;

    /// What a run would change. Writes nothing.
    ///
    /// @throws IllegalArgumentException when an id is neither a task nor a template. The list is then
    ///                                  not the one for this database, so none of it may be applied
    Plan plan(ContextMoveList list) {
        var taskMoves = new ArrayList<Move>();
        var templateMoves = new ArrayList<Move>();
        var closed = 0;
        var unchanged = 0;
        var unknown = new ArrayList<UUID>();

        for (var entry : list.contexts().entrySet()) {
            var id = entry.getKey();
            var task = taskContexts.contextOf(id);
            var current = task.map(TaskContexts.TaskContext::context).or(() -> templateContexts.contextOf(id));
            if (current.isEmpty()) {
                unknown.add(id);
            } else if (task.isPresent() && !task.get().open()) {
                closed++;
            } else if (current.get().equals(entry.getValue())) {
                unchanged++;
            } else {
                (task.isPresent() ? taskMoves : templateMoves).add(new Move(id, current.get(), entry.getValue()));
            }
        }

        if (!unknown.isEmpty()) {
            throw new IllegalArgumentException("No task or template has these ids: " + unknown);
        }
        return new Plan(List.copyOf(taskMoves), List.copyOf(templateMoves), closed, unchanged);
    }

    void apply(Plan plan) {
        plan.tasks().forEach(move -> taskContexts.moveTo(move.id(), move.to()));
        plan.templates().forEach(move -> templateContexts.moveTo(move.id(), move.to()));
    }

    record Move(UUID id, String from, String to) {
    }

    /// @param closed    listed tasks that were closed since the list was made. They stay as they are
    /// @param unchanged listed tasks and templates that already have their new context
    record Plan(List<Move> tasks, List<Move> templates, int closed, int unchanged) {

        String render() {
            var text = new StringBuilder();
            tasks.forEach(move -> text.append(line("task", move)));
            templates.forEach(move -> text.append(line("template", move)));
            return text.append("%d task(s) and %d template(s) to move, %d closed, %d already there"
                    .formatted(tasks.size(), templates.size(), closed, unchanged)).toString();
        }

        private static String line(String kind, Move move) {
            return "%s %s: '%s' -> '%s'%n".formatted(kind, move.id(), move.from(), move.to());
        }
    }
}
