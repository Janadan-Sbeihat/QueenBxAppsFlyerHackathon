"""Classroom dashboard metrics.

Saved mission results are the source of truth for completion. Mission
starts and explicit Safi hint requests are counted separately. Automatic
coaching is never stored here.
"""

from collections import defaultdict

MISSION_IDS = (1, 2, 3, 4, 5)
MISSION_TITLES = {
    1: "Know Your Space",
    2: "Create Strong Passwords",
    3: "Spot Online Tricks",
    4: "Protect Your Privacy",
    5: "Be a Cyber Hero!",
}


def mission_unlocked(mission_id: int, completed_ids: set[int]) -> bool:
    required = {2: {1}, 3: {1, 2}, 4: {1, 2, 3}, 5: {1, 2, 3, 4}}.get(mission_id, set())
    return required.issubset(completed_ids)


def next_mission_label(completed_ids: set[int], started_ids: set[int]) -> str:
    if set(MISSION_IDS).issubset(completed_ids):
        return "All five missions complete"
    for mission_id in MISSION_IDS:
        if mission_id in completed_ids:
            continue
        if mission_unlocked(mission_id, completed_ids):
            if mission_id in started_ids:
                return f"Current: Mission {mission_id}"
            return f"Next: Mission {mission_id}"
        return f"Locked: Mission {mission_id}"
    return "All five missions complete"


def student_status(started_ids: set[int], completed_ids: set[int]) -> str:
    if set(MISSION_IDS).issubset(completed_ids):
        return "completed"
    if started_ids or completed_ids:
        return "in_progress"
    return "not_started"


def _share(part: int, whole: int) -> float:
    if whole <= 0:
        return 0.0
    return round(part / whole, 4)


def build_dashboard(class_row: dict, memberships: list[dict], results: list[dict], starts: list[dict], hints: list[dict]) -> dict:
    completed_by_player = defaultdict(set)
    started_by_player = defaultdict(set)
    hints_by_player = defaultdict(lambda: defaultdict(int))
    hints_by_mission = defaultdict(int)

    for row in results:
        if row.get("completed"):
            completed_by_player[row["player_id"]].add(row["mission_id"])
            started_by_player[row["player_id"]].add(row["mission_id"])
    for row in starts:
        started_by_player[row["player_id"]].add(row["mission_id"])
    for row in hints:
        hints_by_player[row["player_id"]][row["mission_id"]] += 1
        hints_by_mission[row["mission_id"]] += 1

    students = []
    status_counts = {"not_started": 0, "in_progress": 0, "completed": 0}
    started_students = 0
    finished_students = 0
    total_hints = 0

    for membership in memberships:
        player_id = membership["player_id"]
        completed_ids = completed_by_player[player_id]
        started_ids = started_by_player[player_id]
        status = student_status(started_ids, completed_ids)
        status_counts[status] += 1
        if status != "not_started":
            started_students += 1
        if status == "completed":
            finished_students += 1
        hint_total = sum(hints_by_player[player_id].values())
        total_hints += hint_total
        mission_rows = []
        incomplete_started = False
        for mission_id in MISSION_IDS:
            started = mission_id in started_ids
            completed = mission_id in completed_ids
            if started and not completed:
                incomplete_started = True
            mission_rows.append({
                "mission_id": mission_id,
                "title": MISSION_TITLES[mission_id],
                "started": started,
                "completed": completed,
                "status": "completed" if completed else "started" if started else "not_started",
                "hint_count": hints_by_player[player_id][mission_id],
            })
        students.append({
            "player_id": player_id,
            "nickname": membership["nickname"],
            "completed_count": len(completed_ids),
            "status": status,
            "status_label": {
                "not_started": "Not started",
                "in_progress": "In progress",
                "completed": "Completed all five",
            }[status],
            "next_mission": next_mission_label(completed_ids, started_ids),
            "hint_count": hint_total,
            "incomplete_started": incomplete_started,
            "missions": mission_rows,
        })

    joined = len(memberships)
    missions = []
    support_candidates = []
    hint_leaders = []
    for mission_id in MISSION_IDS:
        started = 0
        completed = 0
        incomplete = 0
        for membership in memberships:
            player_id = membership["player_id"]
            did_start = mission_id in started_by_player[player_id]
            did_complete = mission_id in completed_by_player[player_id]
            if did_start:
                started += 1
            if did_complete:
                completed += 1
            if did_start and not did_complete:
                incomplete += 1
        hint_count = hints_by_mission[mission_id]
        missions.append({
            "mission_id": mission_id,
            "title": MISSION_TITLES[mission_id],
            "started": started,
            "completed": completed,
            "started_not_completed": incomplete,
            "hint_count": hint_count,
            "started_share": _share(started, joined),
            "completed_share": _share(completed, joined),
            "incomplete_share": _share(incomplete, started),
        })
        if started:
            support_candidates.append((incomplete / started, incomplete, started, mission_id))
        hint_leaders.append((hint_count, mission_id))

    support = _support_summary(support_candidates)
    hint_focus = _hint_summary(hint_leaders, total_hints)

    return {
        "class": {
            "id": class_row["id"],
            "title": class_row["title"],
            "join_code": class_row["join_code"],
            "join_code_active": class_row["join_code_active"],
        },
        "summary": {
            "joined_students": joined,
            "started_students": started_students,
            "finished_students": finished_students,
            "explicit_hint_requests": total_hints,
        },
        "status": {
            "denominator": joined,
            "not_started": status_counts["not_started"],
            "in_progress": status_counts["in_progress"],
            "completed": status_counts["completed"],
        },
        "missions": missions,
        "support": support,
        "hint_focus": hint_focus,
        "students": students,
    }


def _support_summary(candidates: list[tuple]) -> dict:
    if not candidates:
        return {
            "available": False,
            "tied": False,
            "missions": [],
            "message": "No student has started a mission yet, so incomplete progress cannot be compared.",
        }
    best_share = max(item[0] for item in candidates)
    winners = [item for item in candidates if item[0] == best_share]
    missions = []
    for share, incomplete, started, mission_id in winners:
        missions.append({
            "mission_id": mission_id,
            "title": MISSION_TITLES[mission_id],
            "incomplete": incomplete,
            "started": started,
            "share": round(share, 4),
            "message": (
                f"{incomplete} of {started} students who started Mission {mission_id} haven't finished."
            ),
        })
    if best_share == 0:
        message = "Every student who started a mission has finished it so far."
    elif len(missions) == 1:
        message = missions[0]["message"]
    else:
        names = ", ".join(f"Mission {item['mission_id']}" for item in missions)
        message = f"{names} are tied for the largest share of starters who have not finished."
    return {
        "available": True,
        "tied": len(missions) > 1,
        "missions": missions,
        "message": message,
    }


def _hint_summary(leaders: list[tuple[int, int]], total_hints: int) -> dict:
    if total_hints <= 0:
        return {
            "available": False,
            "tied": False,
            "missions": [],
            "message": "No explicit Safi hint requests yet.",
        }
    best = max(count for count, _mission_id in leaders)
    winners = [
        {
            "mission_id": mission_id,
            "title": MISSION_TITLES[mission_id],
            "hint_count": count,
            "message": f"Mission {mission_id} has {count} explicit Safi hint request{'s' if count != 1 else ''}.",
        }
        for count, mission_id in leaders
        if count == best
    ]
    if len(winners) == 1:
        message = winners[0]["message"]
    else:
        names = ", ".join(f"Mission {item['mission_id']}" for item in winners)
        message = f"{names} are tied with {best} explicit Safi hint requests."
    return {
        "available": True,
        "tied": len(winners) > 1,
        "missions": winners,
        "message": message,
    }
