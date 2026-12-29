-- #113 / ADR-0023: a block can make room for the tasks that are due today, and is then not done for that reason.

ALTER TABLE focus_change
    DROP CONSTRAINT focus_change_reason_check,
    ADD CONSTRAINT focus_change_reason_check
        CHECK (reason IN ('FAMILY', 'SOMETHING_ELSE', 'NOT_IN_THE_MOOD', 'TASKS_DUE_TODAY'));
