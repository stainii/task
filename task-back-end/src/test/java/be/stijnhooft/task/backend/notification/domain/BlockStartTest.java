package be.stijnhooft.task.backend.notification.domain;

import be.stijnhooft.task.backend.focus.StartingBlock;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class BlockStartTest {

    /// The exact shape that `ngsw-worker.js` shows. `DailyDigestTest` says what happens with any other.
    @Test
    void namesTheBlockAndItsDurationAndOpensFocus() {
        assertThat(BlockStart.payloadFor(new StartingBlock("Piano", 45))).isEqualTo(Map.of("notification", Map.of(
                "title", "Piano",
                "body", "45 min",
                "data", Map.of("onActionClick", Map.of(
                        "default", Map.of("operation", "openWindow", "url", "/focus"))))));
    }
}
