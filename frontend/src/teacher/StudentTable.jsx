import { useMemo, useState } from 'react'

export default function StudentTable({ students }) {
  const [query, setQuery] = useState('')
  const [incompleteOnly, setIncompleteOnly] = useState(false)
  const [openId, setOpenId] = useState(null)

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return students.filter((student) => {
      if (incompleteOnly && !student.incomplete_started) return false
      if (needle && !student.nickname.toLowerCase().includes(needle)) return false
      return true
    })
  }, [students, query, incompleteOnly])

  if (!students.length) {
    return <p className="teacher-empty">No students have joined this class yet.</p>
  }

  return (
    <div className="teacher-roster">
      <div className="teacher-roster-tools">
        <label>
          Find a student
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nickname" />
        </label>
        <label className="teacher-check">
          <input
            type="checkbox"
            checked={incompleteOnly}
            onChange={(event) => setIncompleteOnly(event.target.checked)}
          />
          Show students who started a mission but have not completed it
        </label>
      </div>
      <div className="teacher-table-wrap">
        <table className="teacher-table">
          <thead>
            <tr>
              <th>Nickname</th>
              <th>Completed</th>
              <th>Current or next mission</th>
              <th>Safi hints</th>
              <th>Status</th>
              <th>Missions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((student) => (
              <StudentRows
                key={student.player_id}
                student={student}
                open={openId === student.player_id}
                onToggle={() => setOpenId((current) => current === student.player_id ? null : student.player_id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No students match that filter.</p>}
    </div>
  )
}

function StudentRows({ student, open, onToggle }) {
  return (
    <>
      <tr>
        <td data-label="Nickname">{student.nickname}</td>
        <td data-label="Completed">{student.completed_count} of 5</td>
        <td data-label="Current or next">{student.next_mission}</td>
        <td data-label="Safi hints">{student.hint_count} explicit {student.hint_count === 1 ? 'request' : 'requests'}</td>
        <td data-label="Status">
          <span className={`teacher-status teacher-status-${student.status}`}>{student.status_label}</span>
        </td>
        <td data-label="Missions">
          <button type="button" className="teacher-text-button" onClick={onToggle} aria-expanded={open}>
            {open ? 'Hide mission details' : 'Show mission details'}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="teacher-detail-row">
          <td colSpan={6}>
            <ul className="teacher-mission-pills">
              {student.missions.map((mission) => (
                <li key={mission.mission_id}>
                  <strong>Mission {mission.mission_id}</strong>
                  <span>{mission.status === 'completed' ? 'Completed' : mission.status === 'started' ? 'Started, not completed' : 'Not started'}</span>
                  <span>{mission.hint_count} {mission.hint_count === 1 ? 'hint' : 'hints'}</span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  )
}
