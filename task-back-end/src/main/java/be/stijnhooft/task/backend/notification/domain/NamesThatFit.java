package be.stijnhooft.task.backend.notification.domain;

import java.util.List;

/// The names in one notification: the first three, then a count.
///
/// Enough that a normal day is fully named, and short enough to survive Android's two-line collapsed
/// notification, which is where this is read.
final class NamesThatFit {

    private static final int NAMES_SHOWN = 3;

    private NamesThatFit() {
    }

    static String of(List<String> names) {
        if (names.size() <= NAMES_SHOWN) {
            return String.join(", ", names);
        }
        // The boundary is exactly here: four names read as three and "+1 more", never as
        // "+1 more" alone and never as four.
        return String.join(", ", names.subList(0, NAMES_SHOWN))
                + ", +" + (names.size() - NAMES_SHOWN) + " more";
    }
}
