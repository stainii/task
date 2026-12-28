package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.BlockStatus;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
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
        var status = change.status();
        jdbcClient.sql("""
                        INSERT INTO focus_change (id, block_id, date_time, status, voids)
                        VALUES (:id, :blockId, :dateTime, :status, :voids)
                        ON CONFLICT (id) DO NOTHING""")
                .param("id", change.id())
                .param("blockId", change.blockId())
                // The driver takes no Instant.
                .param("dateTime", change.dateTime().atOffset(ZoneOffset.UTC))
                .param("status", status == null ? null : status.name())
                .param("voids", change.voids())
                .update();
    }

    private static FocusChange toChange(ResultSet row) throws SQLException {
        return new FocusChange(
                row.getObject("id", UUID.class),
                row.getObject("block_id", UUID.class),
                row.getObject("date_time", OffsetDateTime.class).toInstant(),
                toStatus(row.getString("status")),
                row.getObject("voids", UUID.class));
    }

    private static @Nullable BlockStatus toStatus(@Nullable String name) {
        return name == null ? null : BlockStatus.valueOf(name);
    }
}
