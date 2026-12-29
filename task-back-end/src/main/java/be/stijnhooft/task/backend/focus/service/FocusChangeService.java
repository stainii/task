package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.FocusBlock;
import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.exception.FocusBlockNotFoundException;
import be.stijnhooft.task.backend.focus.exception.InvalidFocusChangeException;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class FocusChangeService {

    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;

    /// Stores the change. A change that is stored already has no effect, and is not an error. The client
    /// sends a change again when it never got an answer.
    ///
    /// It does not look at the date. A block ticked off on a Sunday evening without a connection may
    /// arrive on Monday.
    ///
    /// @throws FocusBlockNotFoundException when there is no such block, or when it names another one that is not there
    /// @throws InvalidFocusChangeException when it moves the block out of its week or past midnight, or names a block
    ///                                     of another week
    @Transactional
    public void accept(FocusChange change) {
        var block = find(change.blockId());
        block.checkMove(change);
        Stream.of(change.replaces(), change.swapsWith())
                .filter(Objects::nonNull)
                .forEach(other -> block.checkOther(change, find(other)));
        changeRepository.addIfNew(change);
    }

    private FocusBlock find(UUID blockId) {
        return blockRepository.findById(blockId).orElseThrow(() -> new FocusBlockNotFoundException(blockId));
    }
}
