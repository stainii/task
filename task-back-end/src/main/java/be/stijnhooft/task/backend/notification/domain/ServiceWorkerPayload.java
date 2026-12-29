package be.stijnhooft.task.backend.notification.domain;

import java.util.Map;

/// The one shape in which `ngsw-worker.js` shows a notification.
///
/// It owns the `push` event — ADR-0012 chose Angular's `SwPush`, and that is the price of it — and its
/// handler returns without showing anything unless the decrypted payload is
/// `{"notification": {"title": …}}`. So a message serialized as `{title, body, url}` is encrypted
/// correctly, signed correctly, accepted by the push service with a `201`, logged as delivered, and
/// displayed **nowhere**. Every failure in this feature is the same one — a channel that reports success
/// it did not have — which is why the shape is asserted key by key in `DailyDigestTest`,
/// `BlockStartTest` and `OpenBlocksTest` rather than left to a serializer.
final class ServiceWorkerPayload {

    private ServiceWorkerPayload() {
    }

    /// `onActionClick` is ngsw's vocabulary for *what a tap does*: `openWindow` on the url.
    ///
    /// A `Map` rather than a nest of records because one of ngsw's keys is `default`, which is a
    /// Java keyword — three records and a `@JsonProperty` to describe a shape that is not ours to
    /// model.
    static Map<String, Object> of(String title, String body, String url) {
        return Map.of("notification", Map.of(
                "title", title,
                "body", body,
                "data", Map.of("onActionClick", Map.of(
                        "default", Map.of("operation", "openWindow", "url", url)))));
    }
}
