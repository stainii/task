package be.stijnhooft.task.backend.notification.service;

import be.stijnhooft.task.backend.notification.domain.PushSubscription;
import be.stijnhooft.task.backend.notification.webpush.PushOutcome;
import be.stijnhooft.task.backend.notification.webpush.WebPushClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

/// Sends one message to every registered device.
@Service
@RequiredArgsConstructor
@Slf4j
public class PushSender {

    /// Three strings out of a record, the same way `MapToJsonConverter` does it: a mapper with no
    /// configuration to inherit and nothing to inject.
    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    private final PushSubscriptionService subscriptions;
    private final WebPushClient webPushClient;

    /// @param payload    in the shape `ngsw-worker.js` reads, or no device shows it
    /// @param timeToLive how long the push service keeps the message for a device that is off
    /// @param subject    what the message is about, for the log
    public void tellEveryDevice(Map<String, Object> payload, Duration timeToLive, String subject) {
        var devices = subscriptions.all();
        if (devices.isEmpty()) {
            return;
        }
        var bytes = MAPPER.writeValueAsString(payload).getBytes(StandardCharsets.UTF_8);
        var delivered = 0;
        for (PushSubscription device : devices) {
            if (send(device, bytes, timeToLive) == PushOutcome.DELIVERED) {
                delivered++;
            }
        }
        log.info("Notified {} of {} device(s) about {}.", delivered, devices.size(), subject);
    }

    /// One device's failure is one device's failure — `DueTemplateChecker`'s rule, for the same
    /// reason: without it, a phone whose push service is having a bad morning stops the tablet from
    /// being told anything at all.
    private PushOutcome send(PushSubscription device, byte[] payload, Duration timeToLive) {
        try {
            var outcome = webPushClient.send(device.target(), payload, timeToLive);
            if (outcome == PushOutcome.GONE) {
                subscriptions.forget(device);
            }
            return outcome;
        } catch (RuntimeException e) {
            log.error("Could not notify device {}.", device.id(), e);
            return PushOutcome.FAILED;
        }
    }
}
