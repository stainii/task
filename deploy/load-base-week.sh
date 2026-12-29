#!/bin/bash
# Loads the first base week, once (#105), or the links of a week that is loaded (#112). Runs on the box, by hand.
#
#     deploy/load-base-week.sh <file>
#     deploy/load-base-week.sh <file> --links
#
# The file is the owner's data and never enters this repository. Its shape:
# task-back-end/base-week.example.json, and task-back-end/base-week-links.example.json for the links.
#
# The back-end stays up, because each run is one transaction. The load only adds rows, and refuses when topics exist.
# The links replace all links of the week and change nothing else. A save in the app at the same time makes one of
# the two fail, and nothing is half written.

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# deploy.sh's lock: a deploy could change the image or the schema halfway.
LOCK_FILE="/tmp/task-deploy.lock"

main() {
    local variable=TASK_BASEWEEK_FILE
    if [ $# -eq 2 ] && [ "$2" = "--links" ]; then
        variable=TASK_BASEWEEK_LINKSFILE
    elif [ $# -ne 1 ]; then
        die "usage: $0 <file> [--links]"
    fi
    [ -f "$1" ] || die "no file at $1"
    require_env_file

    exec 9>"$LOCK_FILE"
    flock --nonblock 9 || die "a deploy is running"

    # The container runs as another user, so it gets a readable copy in a directory only we can enter.
    STAGING="$(mktemp -d)"
    trap 'rm -rf "$STAGING"' EXIT
    install -m 644 "$1" "$STAGING/base-week.json"

    "$DEPLOY_DIR/backup.sh" || die "the backup did not pass. Nothing was loaded."

    compose run --rm --no-deps \
        --volume "$STAGING/base-week.json:/base-week.json:ro" \
        --env SPRING_PROFILES_ACTIVE=base-week \
        --env "$variable=/base-week.json" \
        back-end
}

main "$@"
