package be.stijnhooft.task.backend.focus.repository;

import be.stijnhooft.task.backend.focus.domain.Topic;
import org.springframework.data.repository.ListCrudRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface TopicRepository extends ListCrudRepository<Topic, UUID> {

    List<Topic> findAllByOrderByPriority();
}
