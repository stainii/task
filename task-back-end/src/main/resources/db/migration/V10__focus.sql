-- #105 / ADR-0023: the base week, and the blocks the server plans from it.
--
-- Every time in this file is a local time in the configured zone. A block holds a day and a time, not
-- an instant, so 18:00 stays 18:00 in a week with a clock change.

CREATE TABLE focus_topic
(
    id          UUID PRIMARY KEY,
    name        TEXT    NOT NULL,

    -- 1 is the most important.
    priority    INTEGER NOT NULL,

    -- A paused topic keeps its blocks, but gets no new ones.
    active      BOOLEAN NOT NULL,

    when_missed TEXT    NOT NULL CHECK (when_missed IN ('RESCHEDULE', 'LAPSE')),

    -- Which open tasks the blocks show, and the context when it is the tasks of one. The context is a
    -- plain label: a task knows nothing about topics.
    shows       TEXT    NOT NULL CHECK (shows IN ('NONE', 'CONTEXT', 'REST')),
    context     TEXT,

    gives_way   BOOLEAN NOT NULL,
    version     BIGINT  NOT NULL,

    CONSTRAINT ck_focus_topic_context CHECK ((shows = 'CONTEXT') = (context IS NOT NULL))
);

-- At most one topic shows the rest.
CREATE UNIQUE INDEX uq_focus_topic_rest ON focus_topic (shows) WHERE shows = 'REST';

CREATE TABLE focus_block_definition
(
    id            UUID PRIMARY KEY,
    topic_id      UUID    NOT NULL REFERENCES focus_topic (id),
    weekday       TEXT    NOT NULL,
    minutes       INTEGER NOT NULL CHECK (minutes > 0),
    start_time    TIME,
    label         TEXT,
    reminder_time TIME,

    CONSTRAINT ck_focus_block_definition_moment
        CHECK ((start_time IS NULL) <> (label IS NULL) AND (label IS NOT NULL OR reminder_time IS NULL))
);

CREATE INDEX idx_focus_block_definition_topic ON focus_block_definition (topic_id);

CREATE TABLE focus_fixed_hours
(
    id        UUID PRIMARY KEY,
    weekday   TEXT   NOT NULL,
    from_time TIME   NOT NULL,
    to_time   TIME   NOT NULL,
    name      TEXT   NOT NULL,
    version   BIGINT NOT NULL,

    CONSTRAINT ck_focus_fixed_hours_order CHECK (to_time > from_time)
);

-- The dated blocks. The id is derived from the definition and the day, so the primary key is what makes
-- planning a week twice add nothing. A block copies what it needs from its definition, and has no
-- foreign key to it: a definition may be removed later, and its past blocks stay.
CREATE TABLE focus_block
(
    id            UUID PRIMARY KEY,
    definition_id UUID    NOT NULL,
    topic_id      UUID    NOT NULL REFERENCES focus_topic (id),
    day           DATE    NOT NULL,
    minutes       INTEGER NOT NULL,
    start_time    TIME,
    label         TEXT,
    reminder_time TIME
);

CREATE INDEX idx_focus_block_day ON focus_block (day);
