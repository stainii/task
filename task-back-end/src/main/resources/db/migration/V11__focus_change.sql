-- #106 / ADR-0023: what the user did to a planned block. Rows are only ever added.
--
-- The id comes from the client, so the primary key is what makes a repeated change do nothing. What a
-- block looks like now is computed from these rows and stored nowhere.
CREATE TABLE focus_change
(
    id        UUID PRIMARY KEY,
    block_id  UUID        NOT NULL REFERENCES focus_block (id),

    -- The client's clock, which orders the changes of a block.
    date_time TIMESTAMPTZ NOT NULL,

    status    TEXT CHECK (status IN ('OPEN', 'DONE')),

    -- The change this one undoes. No foreign key: that change may have been refused.
    voids     UUID,

    CONSTRAINT ck_focus_change_does_one_thing CHECK ((status IS NULL) <> (voids IS NULL))
);

CREATE INDEX idx_focus_change_block ON focus_change (block_id);
