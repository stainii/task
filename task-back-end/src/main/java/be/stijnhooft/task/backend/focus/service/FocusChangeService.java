package be.stijnhooft.task.backend.focus.service;

import be.stijnhooft.task.backend.focus.domain.FocusChange;
import be.stijnhooft.task.backend.focus.exception.FocusBlockNotFoundException;
import be.stijnhooft.task.backend.focus.repository.FocusBlockRepository;
import be.stijnhooft.task.backend.focus.repository.FocusChangeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class FocusChangeService {

    private final FocusBlockRepository blockRepository;
    private final FocusChangeRepository changeRepository;

    /// Stores the change. A change that is stored already has no effect, and is not an error: the client
    /// sends it again when the answer to its first attempt got lost.
    ///
    /// It does not look at the date. A block ticked off on a Sunday evening without a connection may
    /// arrive on Monday.
    ///
    /// @throws FocusBlockNotFoundException when there is no such block
    @Transactional
    public void accept(FocusChange change) {
        if (!blockRepository.existsById(change.blockId())) {
            throw new FocusBlockNotFoundException(change.blockId());
        }
        changeRepository.addIfNew(change);
    }
}
