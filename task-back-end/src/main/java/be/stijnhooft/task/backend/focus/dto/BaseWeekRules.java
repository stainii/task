package be.stijnhooft.task.backend.focus.dto;

import be.stijnhooft.task.backend.focus.domain.Shows;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import org.jspecify.annotations.Nullable;

import java.time.LocalTime;
import java.util.List;
import java.util.stream.Stream;

/// The rules of a base week that look at more than one field. The file with the first base week and the
/// edit in the app share them.
///
/// A rule runs beside the checks of the single fields. So it has to survive a field that is missing.
public interface BaseWeekRules {

    @Nullable List<? extends @Nullable OfTopic> topics();

    @JsonIgnore
    @AssertTrue(message = "at most one topic may show the rest")
    default boolean isOneTopicForTheRest() {
        return presentTopics().filter(topic -> topic.shows() == Shows.REST).count() <= 1;
    }

    @JsonIgnore
    @AssertTrue(message = "must have different names")
    default boolean isEachTopicNamedOnce() {
        var names = presentTopics().map(OfTopic::name).toList();
        return names.stream().distinct().count() == names.size();
    }

    private Stream<OfTopic> presentTopics() {
        var topics = topics();
        return topics == null ? Stream.empty() : topics.stream().mapMulti((topic, present) -> {
            if (topic != null) {
                present.accept(topic);
            }
        });
    }

    interface OfTopic {

        @Nullable String name();

        @Nullable Shows shows();

        @Nullable String context();

        @JsonIgnore
        @AssertTrue(message = "needs a context when it shows CONTEXT, and only then")
        default boolean isContextWhereItBelongs() {
            var context = context();
            return shows() == Shows.CONTEXT ? context != null && !context.isBlank() : context == null;
        }
    }

    interface OfBlock {

        @Nullable Integer minutes();

        @Nullable LocalTime start();

        @Nullable String label();

        @Nullable LocalTime reminder();

        @JsonIgnore
        @AssertTrue(message = "needs either a start or a label")
        default boolean isEitherStartOrLabel() {
            var label = label();
            return (start() == null) == (label != null && !label.isBlank());
        }

        @JsonIgnore
        @AssertTrue(message = "may have a reminder only with a label")
        default boolean isReminderOnlyWithLabel() {
            return reminder() == null || label() != null;
        }

        @JsonIgnore
        @AssertTrue(message = "must end on the day it starts")
        default boolean isWithinOneDay() {
            var start = start();
            var minutes = minutes();
            return start == null || minutes == null || start.toSecondOfDay() / 60 + minutes <= 24 * 60;
        }
    }

    interface OfFixedHours {

        @Nullable LocalTime from();

        @Nullable LocalTime to();

        @JsonIgnore
        @AssertTrue(message = "must end after they start")
        default boolean isInOrder() {
            var from = from();
            var to = to();
            return from == null || to == null || to.isAfter(from);
        }
    }
}
