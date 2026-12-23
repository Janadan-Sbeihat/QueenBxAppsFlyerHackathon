import { useEffect, useState } from 'react'
import { teacherRequest } from '../missionProgress.js'
import { requireClassList, requireDashboard } from '../savedRecords.js'
import { MissionBars, StatusDonut } from './DashboardCharts.jsx'
import StudentTable from './StudentTable.jsx'

export default function TeacherDashboard({ teacher, onSignOut }) {
  const [classes, setClasses] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [dashboard, setDashboard] = useState(null)
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const token = teacher.sessionToken

  async function loadClasses(preferredId = selectedId) {
    const rows = requireClassList(await teacherRequest('/teachers/classes', { sessionToken: token }))
    setClasses(rows)
    const nextId = preferredId && rows.some((row) => row.id === preferredId) ? preferredId : rows[0]?.id || null
    setSelectedId(nextId)
    return nextId
  }

  async function loadDashboard(classId) {
    if (!classId) {
      setDashboard(null)
      return
    }
    const data = requireDashboard(await teacherRequest(`/teachers/classes/${classId}/dashboard`, { sessionToken: token }))
    setDashboard(data)
  }

  async function refresh(preferredId) {
    setLoading(true)
    setError('')
    try {
      const classId = await loadClasses(preferredId)
      await loadDashboard(classId)
    } catch (loadError) {
      setDashboard(null)
      setError(loadError.message || 'The dashboard could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [token])

  async function createClass(event) {
    event.preventDefault()
    if (!title.trim()) return
    setError('')
    try {
      const created = await teacherRequest('/teachers/classes', {
        method: 'POST',
        sessionToken: token,
        body: { title: title.trim() },
      })
      setTitle('')
      await refresh(created.id)
    } catch (createError) {
      setError(createError.message || 'Could not create the class.')
    }
  }

  async function mutate(path) {
    setError('')
    try {
      await teacherRequest(path, { method: 'POST', sessionToken: token })
      await refresh(selectedId)
    } catch (mutateError) {
      setError(mutateError.message || 'The class code could not be updated.')
    }
  }

  async function copyCode() {
    if (!dashboard?.class?.join_code) return
    try {
      await navigator.clipboard.writeText(dashboard.class.join_code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const classroom = dashboard?.class

  return (
    <main className="teacher-shell">
      <header className="teacher-header">
        <div>
          <p className="teacher-kicker">Cyber Escape for Schools</p>
          <h1>Teacher dashboard</h1>
          <p>Signed in as {teacher.displayName || teacher.email}</p>
        </div>
        <button type="button" className="teacher-secondary" onClick={onSignOut}>Sign out</button>
      </header>

      <section className="teacher-toolbar">
        <form onSubmit={createClass} className="teacher-create">
          <label htmlFor="class-title">New class title</label>
          <input id="class-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} />
          <button type="submit">Create class</button>
        </form>
        {classes.length > 0 && (
          <label>
            Your classes
            <select
              value={selectedId || ''}
              onChange={async (event) => {
                const nextId = Number(event.target.value)
                setSelectedId(nextId)
                setLoading(true)
                try {
                  setError('')
                  await loadDashboard(nextId)
                } catch (loadError) {
                  setDashboard(null)
                  setError(loadError.message || 'The dashboard could not be loaded.')
                } finally {
                  setLoading(false)
                }
              }}
            >
              {classes.map((row) => (
                <option key={row.id} value={row.id}>{row.title}</option>
              ))}
            </select>
          </label>
        )}
      </section>

      {loading && <p className="teacher-loading" role="status">Loading class progress…</p>}
      {error && (
        <div className="teacher-error" role="alert">
          <p>{error}</p>
          <button type="button" className="teacher-primary" onClick={() => refresh(selectedId)}>Retry</button>
        </div>
      )}

      {!loading && !error && !classes.length && (
        <section className="teacher-empty">
          <h2>Create your first class</h2>
          <p>Give the class a title, then share the join code with students. Knowing the code is not enough to open this dashboard.</p>
        </section>
      )}

      {!loading && !error && classroom && (
        <>
          <section className="teacher-code-card">
            <div>
              <h2>{classroom.title}</h2>
              <p>Join code: <strong className="teacher-code">{classroom.join_code}</strong></p>
              <p>{classroom.join_code_active ? 'Students can join with this code.' : 'This code is disabled. Current students keep their progress.'}</p>
            </div>
            <div className="teacher-code-actions">
              <button type="button" onClick={copyCode}>{copied ? 'Copied' : 'Copy code'}</button>
              <button type="button" className="teacher-secondary" onClick={() => mutate(`/teachers/classes/${classroom.id}/rotate-code`)}>Rotate code</button>
              {classroom.join_code_active ? (
                <button type="button" className="teacher-secondary" onClick={() => mutate(`/teachers/classes/${classroom.id}/disable-code`)}>Disable code</button>
              ) : (
                <button type="button" className="teacher-secondary" onClick={() => mutate(`/teachers/classes/${classroom.id}/enable-code`)}>Enable code</button>
              )}
              <button type="button" className="teacher-secondary" onClick={() => refresh(selectedId)}>Refresh</button>
            </div>
          </section>

          <section className="teacher-cards" aria-label="Class summary">
            <article><h2>Joined students</h2><p>{dashboard.summary.joined_students}</p></article>
            <article><h2>Students who started</h2><p>{dashboard.summary.started_students}</p></article>
            <article><h2>Finished all five</h2><p>{dashboard.summary.finished_students}</p></article>
            <article><h2>Explicit Safi hints</h2><p>{dashboard.summary.explicit_hint_requests}</p></article>
          </section>

          <section className="teacher-panel">
            <h2>Class status</h2>
            <StatusDonut status={dashboard.status} />
          </section>

          <section className="teacher-panel">
            <h2>Missions 1–5</h2>
            {dashboard.summary.joined_students === 0 ? (
              <div className="teacher-empty">
                <p>Share the class code <strong>{classroom.join_code}</strong> with students.</p>
                <p>Mission counts will appear after students join and start playing.</p>
              </div>
            ) : (
              <MissionBars missions={dashboard.missions} joined={dashboard.summary.joined_students} />
            )}
          </section>

          <section className="teacher-panel">
            <h2>Where the class needs support</h2>
            <p>{dashboard.support.message}</p>
            {dashboard.support.tied && dashboard.support.missions?.map((item) => (
              <p key={`support-${item.mission_id}`}>{item.message}</p>
            ))}
            <p>{dashboard.hint_focus.message}</p>
            <p className="teacher-note">Incomplete progress and hint use are signals to investigate, not a diagnosis.</p>
          </section>

          <section className="teacher-panel">
            <h2>Student progress</h2>
            <StudentTable students={dashboard.students} />
          </section>
        </>
      )}
    </main>
  )
}
