package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.domain.NotDoneReason;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/// Plain SQL, for the reason `FocusBlockRepository` gives.
@Repository
@RequiredArgsConstructor
public class FocusChangeRepository {

    private final JdbcClient jdbcClient;

    public List<FocusChange> findByBlockIds(Collection<UUID> blockIds) {
        if (blockIds.isEmpty()) {
            return List.of();
        }
        return jdbcClient.sql("SELECT * FROM focus_change WHERE block_id IN (:blockIds)")
                .param("blockIds", blockIds)
                .query((row, _) -> toChange(row))
                .list();
    }

    /// Adds the change, unless it is there already.
    public void addIfNew(FocusChange change) {
        jdbcClient.sql("""
                        INSERT INTO focus_change (
                            id, block_id, date_time, status, reason, day, start_time, replaces, swaps_with, voids)
                        VALUES (:id, :blockId, :dateTime, :status, :reason, :day, :start,
                            :replaces, :swapsWith, :voids)
                        ON CONFLICT (id) DO NOTHING""")
                .param("id", change.id())
                .param("blockId", change.blockId())
                // The driver takes no Instant.
                .param("dateTime", change.dateTime().atOffset(ZoneOffset.UTC))
                .param("status", nameOf(change.status()))
                .param("reason", nameOf(change.reason()))
                .param("day", change.day())
                .param("start", change.start())
                .param("replaces", change.replaces())
                .param("swapsWith", change.swapsWith())
                .param("voids", change.voids())
                .update();
    }

    private static FocusChange toChange(ResultSet row) throws SQLException {
        return new FocusChange(
                row.getObject("id", UUID.class),
                row.getObject("block_id", UUID.class),
                row.getObject("date_time", OffsetDateTime.class).toInstant(),
                toEnum(BlockStatus.class, row.getString("status")),
                toEnum(NotDoneReason.class, row.getString("reason")),
                row.getObject("day", LocalDate.class),
                row.getObject("start_time", LocalTime.class),
                row.getObject("replaces", UUID.class),
                row.getObject("swaps_with", UUID.class),
                row.getObject("voids", UUID.class));
    }

    private static @Nullable String nameOf(@Nullable Enum<?> value) {
        return value == null ? null : value.name();
    }

    private static <E extends Enum<E>> @Nullable E toEnum(Class<E> type, @Nullable String name) {
        return name == null ? null : Enum.valueOf(type, name);
    }
}
