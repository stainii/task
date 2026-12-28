/// The one-off command that moves tasks and templates to another context
/// ([#115](https://github.com/stainii/task/issues/115)).
///
/// It applies a list the owner approved, and writes only through the ports of `task` and `template`.
/// How to run it: `docs/operating-manual.md`.
@NullMarked
package be.stijnhooft.task.backend.contextmove;

import org.jspecify.annotations.NullMarked;
