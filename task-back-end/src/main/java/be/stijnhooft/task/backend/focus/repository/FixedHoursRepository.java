package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.FixedHours;
import org.springframework.data.repository.ListCrudRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface FixedHoursRepository extends ListCrudRepository<FixedHours, UUID> {
}
