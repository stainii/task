-- #129 / ADR-0023: a day on which Focus asks nothing. A row means that the day is off.
--
-- It stands apart from the base week, so no save and no planning turns a day on again.
CREATE TABLE focus_day_off
(
    day   DATE PRIMARY KEY,

    -- When the day was turned off, by the client's clock. It is compared with the moves in focus_change.
    since TIMESTAMPTZ NOT NULL
);
