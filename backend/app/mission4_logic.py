"""Round order for Mission 4. These helpers never accept chat text."""

MISSION4_SCORE = 200


def hint_status(session: dict, round_id: str) -> str:
    if session["completed"] or session["current_round"] == "done":
        return "closed"
    if session["current_round"] != round_id:
        return "out_of_order"
    return "ok"


def apply_resolve(session: dict, round_id: str) -> tuple[dict, str]:
    """Return the next session row and a status.

    status is one of: advanced, completed_now, idempotent, out_of_order.
    A hint must not call this.
    """
    if round_id not in ("phone", "school"):
        return session, "out_of_order"
    if session["completed"] or session["current_round"] == "done":
        return session, "idempotent"
    if session["current_round"] != round_id:
        if session.get(f"{round_id}_resolved"):
            return session, "idempotent"
        return session, "out_of_order"

    updated = dict(session)
    updated[f"{round_id}_resolved"] = True
    if round_id == "phone":
        updated["current_round"] = "school"
        return updated, "advanced"
    updated["current_round"] = "done"
    updated["completed"] = True
    return updated, "completed_now"


def public_session(row: dict) -> dict:
    return {
        "session_id": row["id"],
        "mission_id": 4,
        "round_id": row["current_round"],
        "phone_resolved": row["phone_resolved"],
        "school_resolved": row["school_resolved"],
        "completed": row["completed"],
    }
