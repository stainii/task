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

/// Plain SQL and not a `CrudRepository`, because `ON CONFLICT` and `FOR UPDATE` have no counterpart there.
@Repository
@RequiredArgsConstructor
public class FocusBlockRepository {

    private final JdbcClient jdbcClient;

    public List<FocusBlock> findByDayBetween(LocalDate first, LocalDate last) {
        return findByDayBetween(first, last, "");
    }

    /// The same blocks, locked until the transaction ends. A new change to one of them waits until then.
    public List<FocusBlock> lockByDayBetween(LocalDate first, LocalDate last) {
        return findByDayBetween(first, last, " ORDER BY id FOR UPDATE");
    }

    private List<FocusBlock> findByDayBetween(LocalDate first, LocalDate last, String suffix) {
        return jdbcClient.sql("SELECT * FROM focus_block WHERE day BETWEEN :first AND :last" + suffix)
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
    public void addIfNew(FocusBlock block) {
        jdbcClient.sql("""
                        INSERT INTO focus_block
                            (id, definition_id, topic_id, day, minutes, start_time, label, reminder_time)
                        VALUES (:id, :definitionId, :topicId, :day, :minutes, :startTime, :label, :reminderTime)
                        ON CONFLICT (id) DO NOTHING""")
                .paramSource(block)
                .update();
    }

    /// The id says the definition and the day, so only the rest can differ.
    public void update(FocusBlock block) {
        jdbcClient.sql("""
                        UPDATE focus_block
                        SET minutes = :minutes, start_time = :startTime, label = :label, reminder_time = :reminderTime
                        WHERE id = :id""")
                .paramSource(block)
                .update();
    }

    /// Removes the block and the changes to it. Only for a block whose changes were all undone.
    public void delete(UUID id) {
        jdbcClient.sql("DELETE FROM focus_change WHERE block_id = :id").param("id", id).update();
        jdbcClient.sql("DELETE FROM focus_block WHERE id = :id").param("id", id).update();
    }
}
