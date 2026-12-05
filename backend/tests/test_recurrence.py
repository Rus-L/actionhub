from datetime import UTC, datetime

from app.domain.recurrence import canonicalize, expand, is_occurrence, next_slot


def test_weekly_tuesday_keeps_the_evening_in_the_account_zone() -> None:
    start = datetime(2026, 11, 9, tzinfo=UTC)
    end = datetime(2026, 11, 25, tzinfo=UTC)
    found = expand(
        "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0", start, end, "Europe/Moscow"
    )
    assert found == [
        datetime(2026, 11, 10, 13, 0, tzinfo=UTC),
        datetime(2026, 11, 17, 13, 0, tzinfo=UTC),
        datetime(2026, 11, 24, 13, 0, tzinfo=UTC),
    ]
    assert is_occurrence(
        "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0", found[0], "Europe/Moscow"
    )


def test_weekly_several_days_expand_in_weekday_order() -> None:
    assert canonicalize("FREQ=WEEKLY;BYDAY=TH,MO;BYHOUR=10;BYMINUTE=0") == (
        "FREQ=WEEKLY;BYDAY=MO,TH;BYHOUR=10;BYMINUTE=0"
    )
    start = datetime(2026, 11, 9, tzinfo=UTC)
    end = datetime(2026, 11, 16, tzinfo=UTC)
    found = expand("FREQ=WEEKLY;BYDAY=TH,MO;BYHOUR=10;BYMINUTE=0", start, end, "Europe/Moscow")
    assert found == [
        datetime(2026, 11, 9, 7, 0, tzinfo=UTC),
        datetime(2026, 11, 12, 7, 0, tzinfo=UTC),
    ]


def test_yearly_keeps_the_month_and_day() -> None:
    start = datetime(2026, 1, 1, tzinfo=UTC)
    end = datetime(2028, 1, 1, tzinfo=UTC)
    found = expand(
        "FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=14;BYHOUR=9;BYMINUTE=0", start, end, "Europe/Moscow"
    )
    assert found == [
        datetime(2026, 11, 14, 6, 0, tzinfo=UTC),
        datetime(2027, 11, 14, 6, 0, tzinfo=UTC),
    ]
    assert is_occurrence(
        "FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=14;BYHOUR=9;BYMINUTE=0", found[0], "Europe/Moscow"
    )


def test_workdays_are_monday_through_friday() -> None:
    rule = "FREQ=DAILY;BYDAY=FR,MO,WE,TU,TH;BYHOUR=9;BYMINUTE=0"
    assert canonicalize(rule) == "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0"
    start = datetime(2026, 11, 9, tzinfo=UTC)
    end = datetime(2026, 11, 16, tzinfo=UTC)
    found = expand(rule, start, end, "Europe/Moscow")
    assert found == [
        datetime(2026, 11, 9, 6, 0, tzinfo=UTC),
        datetime(2026, 11, 10, 6, 0, tzinfo=UTC),
        datetime(2026, 11, 11, 6, 0, tzinfo=UTC),
        datetime(2026, 11, 12, 6, 0, tzinfo=UTC),
        datetime(2026, 11, 13, 6, 0, tzinfo=UTC),
    ]


def test_dates_before_the_first_event_are_left_out() -> None:
    start = datetime(2020, 1, 1, tzinfo=UTC)
    end = datetime(2026, 11, 25, tzinfo=UTC)
    found = expand(
        "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
        start,
        end,
        "Europe/Moscow",
        datetime(2026, 11, 10).date(),
    )
    assert found[0] == datetime(2026, 11, 10, 13, 0, tzinfo=UTC)
    assert found[-1] == datetime(2026, 11, 24, 13, 0, tzinfo=UTC)
    assert all(item >= datetime(2026, 11, 10, tzinfo=UTC) for item in found)


def test_until_stops_the_series() -> None:
    found = expand(
        "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0;UNTIL=20261117T125959Z",
        datetime(2026, 11, 9, tzinfo=UTC),
        datetime(2026, 11, 25, tzinfo=UTC),
        "Europe/Moscow",
    )
    assert found == [datetime(2026, 11, 10, 13, 0, tzinfo=UTC)]


def test_third_tuesday_of_each_month_keeps_that_weekday() -> None:
    rule = "FREQ=MONTHLY;BYDAY=3TU;BYHOUR=10;BYMINUTE=30"
    assert canonicalize(rule) == rule
    found = expand(
        rule,
        datetime(2026, 11, 1, tzinfo=UTC),
        datetime(2027, 2, 1, tzinfo=UTC),
        "Europe/Moscow",
    )
    assert found == [
        datetime(2026, 11, 17, 7, 30, tzinfo=UTC),
        datetime(2026, 12, 15, 7, 30, tzinfo=UTC),
        datetime(2027, 1, 19, 7, 30, tzinfo=UTC),
    ]


def test_biweekly_follows_the_series_start() -> None:
    rule = "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;BYHOUR=11;BYMINUTE=0"
    first = datetime(2026, 6, 8).date()
    monday = datetime(2026, 11, 29, 21, 0, tzinfo=UTC)
    next_monday = datetime(2026, 11, 30, 21, 0, tzinfo=UTC)
    assert expand(rule, monday, next_monday, "Europe/Moscow", first) == []
    previous = datetime(2026, 11, 22, 21, 0, tzinfo=UTC)
    assert expand(rule, previous, monday, "Europe/Moscow", first) == [
        datetime(2026, 11, 23, 8, 0, tzinfo=UTC)
    ]
    assert not is_occurrence(
        rule, datetime(2026, 11, 30, 8, 0, tzinfo=UTC), "Europe/Moscow", first
    )
    assert is_occurrence(rule, datetime(2026, 11, 23, 8, 0, tzinfo=UTC), "Europe/Moscow", first)


def test_next_slot_skips_the_planned_one_and_missed_days() -> None:
    rule = "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0"
    tuesday = datetime(2026, 11, 10, 13, 0, tzinfo=UTC)
    early = datetime(2026, 11, 8, 9, 0, tzinfo=UTC)
    early_next = next_slot(rule, tuesday, early, "Europe/Moscow")
    assert early_next == datetime(2026, 11, 17, 13, 0, tzinfo=UTC)
    missed = datetime(2026, 12, 5, 12, 0, tzinfo=UTC)
    missed_next = next_slot(rule, tuesday, missed, "Europe/Moscow")
    assert missed_next == datetime(2026, 12, 8, 13, 0, tzinfo=UTC)


def test_rule_is_stored_in_a_stable_order() -> None:
    assert canonicalize("byday=tu;freq=weekly;byminute=0;byhour=16") == (
        "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0"
    )
