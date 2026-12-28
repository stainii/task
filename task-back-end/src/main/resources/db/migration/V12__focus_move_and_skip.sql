-- #108 / ADR-0023: a block can be moved and can be not done, and the base week says where it may move to.

ALTER TABLE focus_change
    -- Why the block was not done.
    ADD COLUMN reason     TEXT CHECK (reason IN ('FAMILY', 'SOMETHING_ELSE', 'NOT_IN_THE_MOOD')),

    -- Where the block moves to. Local, as in focus_block.
    ADD COLUMN day        DATE,
    ADD COLUMN start_time TIME,

    DROP CONSTRAINT focus_change_status_check,
    ADD CONSTRAINT ck_focus_change_status CHECK (status IN ('OPEN', 'DONE', 'NOT_DONE')),

    DROP CONSTRAINT ck_focus_change_does_one_thing,
    ADD CONSTRAINT ck_focus_change_sets_or_voids
        CHECK ((status IS NOT NULL OR day IS NOT NULL) <> (voids IS NOT NULL)),
    ADD CONSTRAINT ck_focus_change_day_with_time CHECK ((day IS NULL) = (start_time IS NULL)),
    ADD CONSTRAINT ck_focus_change_reason CHECK (reason IS NULL OR status IS NOT DISTINCT FROM 'NOT_DONE');

CREATE TABLE focus_allowed_moment
(
    id                 UUID PRIMARY KEY,
    weekday            TEXT    NOT NULL,
    start_time         TIME    NOT NULL,

    -- Null means every topic, and a block of any length.
    topic_id           UUID REFERENCES focus_topic (id),
    max_minutes        INTEGER CHECK (max_minutes > 0),

    costs_free_time    BOOLEAN NOT NULL,

    -- Whether it is free although it lies in fixed hours.
    during_fixed_hours BOOLEAN NOT NULL,

    version            BIGINT  NOT NULL
);
