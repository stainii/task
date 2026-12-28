package be.stijnhooft.task.backend.task.service.helper;

import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/// An emitter that can be closed once. However it was closed first is how the stream ends.
///
/// Heartbeats and patches are sent from other threads than the one that closes the stream, so a
/// send can always find the stream just closed. Spring's own emitter lets the `completeWithError`
/// that follows replace a clean close that has not reached the client yet, and the client then sees
/// a dropped connection instead of the end of the stream.
///
/// The close callback runs from here because Spring's `onCompletion` does not cover every close: it
/// is never called for an emitter that was closed before the response was attached to it, which is
/// what a resync does.
///
/// Closing never fails. When a device drops its connection, Tomcat ends the request itself and then
/// refuses to have it ended again. The one closing here is often a thread that is saving a patch, and
/// somebody else's lost connection is no reason for that save to fail.
@Slf4j
class FirstCloseWinsSseEmitter extends SseEmitter {

    private boolean closed;
    private @Nullable Runnable closeCallback;

    FirstCloseWinsSseEmitter(Long timeout) {
        super(timeout);
    }

    void onClose(Runnable callback) {
        this.closeCallback = callback;
    }

    @Override
    public void complete() {
        closeOnce(super::complete);
    }

    @Override
    public void completeWithError(Throwable ex) {
        closeOnce(() -> super.completeWithError(ex));
    }

    /// Under the lock that `send` takes too, so a send either precedes the close or finds it done.
    private void closeOnce(Runnable close) {
        writeLock.lock();
        try {
            if (closed) {
                return;
            }
            closed = true;
            try {
                close.run();
            } catch (IllegalStateException e) {
                log.debug("The container had already ended the request of SSE Emitter {}", this, e);
            }
            if (closeCallback != null) {
                closeCallback.run();
            }
        } finally {
            writeLock.unlock();
        }
    }
}
