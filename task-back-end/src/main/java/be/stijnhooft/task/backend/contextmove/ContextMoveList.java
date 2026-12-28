package be.stijnhooft.task.backend.contextmove;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/// The approved list: the new context per task id or template id.
///
/// One `id,context` per line. Only the first comma separates, so a context may hold one. Blank
/// lines and lines that start with `#` are skipped.
record ContextMoveList(Map<UUID, String> contexts) {

    /// @throws IllegalArgumentException when any line is unusable, naming the line but not its
    ///                                  content: the list is the owner's data and this ends up in a log
    static ContextMoveList parse(List<String> lines) {
        var contexts = new LinkedHashMap<UUID, String>();
        for (var index = 0; index < lines.size(); index++) {
            var line = lines.get(index).strip();
            if (line.isEmpty() || line.startsWith("#")) {
                continue;
            }
            var comma = line.indexOf(',');
            var context = line.substring(comma + 1).strip();
            if (comma < 0 || context.isEmpty()) {
                throw unusable(index, "is not `id,context`");
            }
            if (contexts.put(idOn(line.substring(0, comma).strip(), index), context) != null) {
                throw unusable(index, "repeats an id");
            }
        }
        return new ContextMoveList(contexts);
    }

    private static UUID idOn(String id, int index) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException notAnId) {
            throw unusable(index, "does not start with an id");
        }
    }

    private static IllegalArgumentException unusable(int index, String why) {
        return new IllegalArgumentException("Line " + (index + 1) + " of the list " + why + ".");
    }
}
