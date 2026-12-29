package be.stijnhooft.task.backend.notification.domain;

import java.util.List;
import java.util.Map;

/// What the 21:00 push says: the topics of the blocks that the review asks about. A tap opens the review.
public final class OpenBlocks {

    private static final String TITLE = "Still open today";
    private static final String REVIEW = "/focus/review";

    private OpenBlocks() {
    }

    public static Map<String, Object> payloadFor(List<String> topics) {
        return ServiceWorkerPayload.of(TITLE, NamesThatFit.of(topics), REVIEW);
    }
}
