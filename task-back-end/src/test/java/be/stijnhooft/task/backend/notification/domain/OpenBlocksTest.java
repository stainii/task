package be.stijnhooft.task.backend.notification.domain;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class OpenBlocksTest {

    /// The exact shape that `ngsw-worker.js` shows. `DailyDigestTest` says what happens with any other.
    @Test
    void namesTheTopicsThatFitAndOpensTheReview() {
        assertThat(OpenBlocks.payloadFor(List.of("Piano", "Running", "Reading", "Chess")))
                .isEqualTo(Map.of("notification", Map.of(
                        "title", "Still open today",
                        "body", "Piano, Running, Reading, +1 more",
                        "data", Map.of("onActionClick", Map.of(
                                "default", Map.of("operation", "openWindow", "url", "/focus/review"))))));
    }
}
