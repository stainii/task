#!/bin/bash
# Moves tasks and templates to another context, once (#115). Runs on the box, by hand.
#
#     deploy/move-contexts.sh <list>            dry run: prints what would change, writes nothing
#     deploy/move-contexts.sh <list> --apply    backs up, moves, and checks
#
# The list has one `id,context` per line. It is the owner's data and never enters this repository.
#
# THE BACK-END IS STOPPED WHILE THE MOVES ARE WRITTEN. They are written by a separate process, which
# cannot reach the streams the back-end holds open. A device on such a stream could receive a newer
# patch first, move its cursor past the moves, and never get them. With the back-end stopped, every
# device reconnects from its old cursor and receives them all.

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# deploy.sh's lock: a deploy would start the back-end again halfway.
LOCK_FILE="/tmp/task-deploy.lock"

main() {
    [ $# -eq 1 ] || { [ $# -eq 2 ] && [ "$2" = "--apply" ]; } || die "usage: $0 <list> [--apply]"
    [ -f "$1" ] || die "no list at $1"
    require_env_file

    # The container runs as another user, so it gets a readable copy in a directory only we can enter.
    STAGING="$(mktemp -d)"
    trap 'rm -rf "$STAGING"' EXIT
    install -m 644 "$1" "$STAGING/moves.csv"

    if [ $# -eq 1 ]; then
        move true
        return
    fi

    exec 9>"$LOCK_FILE"
    flock --nonblock 9 || die "a deploy is running"
    "$DEPLOY_DIR/backup.sh" || die "the backup did not pass. Nothing was moved."

    trap 'compose up --detach --no-deps back-end; rm -rf "$STAGING"' EXIT
    compose stop back-end
    move false
    say "move: checking. This must say 0 task(s) and 0 template(s) to move"
    move true
}

move() {
    compose run --rm --no-deps \
        --volume "$STAGING/moves.csv:/moves.csv:ro" \
        --env SPRING_PROFILES_ACTIVE=context-move \
        --env TASK_CONTEXTMOVE_FILE=/moves.csv \
        --env TASK_CONTEXTMOVE_DRYRUN="$1" \
        back-end
}

main "$@"
