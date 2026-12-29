-- #112 / ADR-0023: a block can count for, stand in for or swap with another one, and a topic has ideas.

-- No foreign keys on the links. A save of the base week writes one topic after the other, and it drops a link to
-- what it removes.
ALTER TABLE focus_block_definition
    ADD COLUMN counts_for_topic_id UUID,
    ADD COLUMN stands_in_for       UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN swaps_with_id       UUID;

ALTER TABLE focus_topic
    ADD COLUMN ideas TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE focus_change
    -- The other block that this one names. No foreign key: planning may remove that block once the change is undone.
    ADD COLUMN replaces   UUID,
    ADD COLUMN swaps_with UUID,

    ADD CONSTRAINT ck_focus_change_replaces CHECK (replaces IS NULL OR status IS NOT DISTINCT FROM 'DONE'),
    DROP CONSTRAINT ck_focus_change_sets_or_voids,
    ADD CONSTRAINT ck_focus_change_sets_or_voids
        CHECK ((status IS NOT NULL OR day IS NOT NULL OR swaps_with IS NOT NULL) <> (voids IS NOT NULL));
