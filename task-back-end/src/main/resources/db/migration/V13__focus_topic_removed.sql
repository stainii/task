-- #109 / ADR-0023: a topic can be removed in the app. Its blocks stay, so its row stays as well.

ALTER TABLE focus_topic
    ADD COLUMN removed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT ck_focus_topic_removed_is_not_active CHECK (NOT (removed AND active));

-- A removed topic no longer takes the place of the one topic that shows the rest.
DROP INDEX uq_focus_topic_rest;
CREATE UNIQUE INDEX uq_focus_topic_rest ON focus_topic (shows) WHERE shows = 'REST' AND NOT removed;
