package be.stijnhooft.task.backend.focus.baseweek;

import be.stijnhooft.task.backend.focus.domain.AllowedMoment;
import be.stijnhooft.task.backend.focus.domain.BlockDefinition;
import be.stijnhooft.task.backend.focus.domain.BlockLinks;
import be.stijnhooft.task.backend.focus.domain.FixedHours;
import be.stijnhooft.task.backend.focus.domain.Topic;
import be.stijnhooft.task.backend.focus.repository.AllowedMomentRepository;
import be.stijnhooft.task.backend.focus.repository.FixedHoursRepository;
import be.stijnhooft.task.backend.focus.repository.TopicRepository;
import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/// Loads the first base week, and plans its blocks. Or gives links to the blocks of a week that is loaded already. All
/// of the file, or nothing.
@Service
@RequiredArgsConstructor
class BaseWeekLoader {

    /// An unknown field is a typing mistake.
    private static final JsonMapper MAPPER = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    private final TopicRepository topicRepository;
    private final FixedHoursRepository fixedHoursRepository;
    private final AllowedMomentRepository allowedMomentRepository;
    private final FocusPlanner focusPlanner;
    private final Validator validator;

    /// @throws IllegalStateException    when there are topics already
    /// @throws IllegalArgumentException when the file is unusable
    @Transactional
    public void load(Path path) {
        if (topicRepository.count() > 0) {
            throw new IllegalStateException("There is a base week already. Nothing was loaded.");
        }

        var file = read(path, BaseWeekFile.class);
        // The ids come first, because a block may name a topic or a block that is further on in the file.
        var topicIds = file.topics().stream()
                .collect(Collectors.toMap(BaseWeekFile.TopicEntry::name, _ -> UUID.randomUUID()));
        var namedBlockIds = file.topics().stream()
                .flatMap(topic -> topic.blocks().stream())
                .flatMap(block -> Stream.ofNullable(block.name()))
                .collect(Collectors.toMap(Function.identity(), _ -> UUID.randomUUID()));
        var topics = new ArrayList<Topic>();
        for (var entry : file.topics()) {
            topics.add(topic(entry, topics.size() + 1, topicIds, namedBlockIds));
        }
        topicRepository.saveAll(topics);
        fixedHoursRepository.saveAll(file.fixedHours().stream().map(BaseWeekLoader::fixedHours).toList());
        allowedMomentRepository.saveAll(file.allowedMoments().stream()
                .map(entry -> allowedMoment(entry, topicIds))
                .toList());
        focusPlanner.plan();
    }

    /// Replaces all links of the base week, so a second run with the same file changes nothing. The blocks themselves
    /// and the plan stay as they are.
    ///
    /// @throws IllegalArgumentException when the file is unusable
    @Transactional
    public void link(Path path) {
        var topics = topicRepository.findAllByOrderByPriority().stream().filter(topic -> !topic.removed()).toList();
        var links = new LinksOfWeek(topics).from(read(path, BaseWeekLinksFile.class));
        topicRepository.saveAll(topics.stream()
                .map(topic -> topic.withBlockDefinitions(topic.blockDefinitions().stream()
                        .map(definition -> definition.withLinks(
                                links.getOrDefault(definition.id(), BlockLinks.NONE)))
                        .collect(Collectors.toSet())))
                .toList());
    }

    private <T> T read(Path path, Class<T> type) {
        T file;
        try {
            file = MAPPER.readValue(path, type);
        } catch (JacksonException e) {
            // Without the cause, which quotes the file.
            var location = e.getLocation();
            throw new IllegalArgumentException("The base week file cannot be read. Look at line "
                    + (location == null ? "?" : location.getLineNr()) + ", or just above it.");
        }

        var violations = validator.validate(file);
        if (!violations.isEmpty()) {
            throw new IllegalArgumentException(violations.stream()
                    .map(BaseWeekLoader::describe)
                    .sorted()
                    .collect(Collectors.joining("; ", "The base week file is not usable: ", ".")));
        }
        return file;
    }

    private static String describe(ConstraintViolation<?> violation) {
        return violation.getPropertyPath() + " " + violation.getMessage();
    }

    private static Topic topic(BaseWeekFile.TopicEntry entry, int priority, Map<String, UUID> topicIds,
                               Map<String, UUID> namedBlockIds) {
        var definitions = entry.blocks().stream()
                .map(block -> new BlockDefinition(
                        Objects.requireNonNullElseGet(namedBlockIds.get(block.name()), UUID::randomUUID),
                        block.weekday(), block.minutes(), block.start(), block.label(), block.reminder(),
                        new BlockLinks(
                                block.countsFor() == null ? null : topicIds.get(block.countsFor()),
                                block.namesOfStandIns().map(namedBlockIds::get).collect(Collectors.toSet()),
                                block.swapsWith() == null ? null : namedBlockIds.get(block.swapsWith()))))
                .collect(Collectors.toSet());
        return new Topic(Objects.requireNonNull(topicIds.get(entry.name())), entry.name(), priority, true, false, entry.whenMissed(), entry.shows(),
                entry.context(), entry.givesWay(), List.of(), definitions, 0);
    }

    private static FixedHours fixedHours(BaseWeekFile.FixedHoursEntry entry) {
        return new FixedHours(UUID.randomUUID(), entry.weekday(), entry.from(), entry.to(), entry.name(), 0);
    }

    private static AllowedMoment allowedMoment(BaseWeekFile.AllowedMomentEntry entry, Map<String, UUID> topicIds) {
        return new AllowedMoment(UUID.randomUUID(), entry.weekday(), entry.start(),
                entry.topic() == null ? null : topicIds.get(entry.topic()), entry.maxMinutes(),
                Boolean.TRUE.equals(entry.costsFreeTime()), Boolean.TRUE.equals(entry.duringFixedHours()), 0);
    }
}
