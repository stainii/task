package be.stijnhooft.task.backend.notification.domain;

import be.stijnhooft.task.backend.focus.StartingBlock;

import java.util.Map;

/// What a focus block says when it starts. It names its topic and its length, and a tap opens Focus.
public final class BlockStart {

    private static final String FOCUS = "/focus";

    private BlockStart() {
    }

    public static Map<String, Object> payloadFor(StartingBlock block) {
        return ServiceWorkerPayload.of(block.topic(), block.minutes() + " min", FOCUS);
    }
}
