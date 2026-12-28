package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/// Plain SQL and not a `CrudRepository`, because a planned block is only ever added or read, and
/// `ON CONFLICT` has no counterpart there.
@Repository
@RequiredArgsConstructor
public class FocusBlockRepository {

    private final JdbcClient jdbcClient;

    public List<FocusBlock> findByDayBetween(LocalDate first, LocalDate last) {
        return jdbcClient.sql("SELECT * FROM focus_block WHERE day BETWEEN :first AND :last")
                .param("first", first)
                .param("last", last)
                .query(FocusBlock.class)
                .list().stream()
                .map(Objects::requireNonNull)
                .toList();
    }

    public Optional<FocusBlock> findById(UUID id) {
        return jdbcClient.sql("SELECT * FROM focus_block WHERE id = :id")
                .param("id", id)
                .query(FocusBlock.class)
                .optional();
    }

    /// Adds the block, unless it was planned before.
    ///
    /// `ON CONFLICT` and not a check first: the command that loads the base week runs beside a live
    /// back-end, and both plan.
    ///
    /// @return whether the block was added
    public boolean addIfNew(FocusBlock block) {
        return jdbcClient.sql("""
                        INSERT INTO focus_block
                            (id, definition_id, topic_id, day, minutes, start_time, label, reminder_time)
                        VALUES (:id, :definitionId, :topicId, :day, :minutes, :startTime, :label, :reminderTime)
                        ON CONFLICT (id) DO NOTHING""")
                .paramSource(block)
                .update() > 0;
    }
}
