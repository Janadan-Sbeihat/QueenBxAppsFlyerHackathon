import { useEffect, useState } from 'react'
import { teacherLogin, teacherRequest, teacherSignup } from '../missionProgress.js'
import TeacherDashboard from './TeacherDashboard.jsx'
import { clearTeacherSession, loadTeacherSession, saveTeacherSession } from './teacherSession.js'
import './Teacher.css'

export default function TeacherApp({ onBack }) {
  const [teacher, setTeacher] = useState(loadTeacherSession)
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!teacher?.sessionToken) return
    teacherRequest('/teachers/me', { sessionToken: teacher.sessionToken }).catch(() => {
      clearTeacherSession()
      setTeacher(null)
    })
  }, [teacher])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const payload = mode === 'signup'
        ? await teacherSignup({ email, display_name: displayName, password })
        : await teacherLogin({ email, password })
      const next = {
        id: payload.id,
        email: payload.email,
        displayName: payload.display_name,
        sessionToken: payload.session_token,
      }
      saveTeacherSession(next)
      setTeacher(next)
    } catch (authError) {
      setError(authError.message || 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  if (teacher) {
    return (
      <TeacherDashboard
        teacher={teacher}
        onSignOut={() => {
          clearTeacherSession()
          setTeacher(null)
        }}
      />
    )
  }

  const signingUp = mode === 'signup'

  return (
    <main className="teacher-shell teacher-auth">
      <div className="teacher-auth-card">
        <button type="button" className="teacher-secondary" onClick={onBack}>Back to Cyber Escape</button>
        <p className="teacher-kicker">Cyber Escape for Schools</p>
        <h1>{signingUp ? 'Create a teacher account' : 'Teacher sign-in'}</h1>
        <p className="teacher-auth-copy">Sign in with a teacher account. A class code is not enough to open class progress.</p>
        <form onSubmit={submit} className="teacher-auth-form">
          {signingUp && (
            <label htmlFor="teacher-display-name">
              Display name
              <input
                id="teacher-display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                maxLength={40}
              />
            </label>
          )}
          <label htmlFor="teacher-email">
            Email
            <input
              id="teacher-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label htmlFor="teacher-password">
            Password
            <input
              id="teacher-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
            />
          </label>
          {error && <p className="teacher-error" role="alert">{error}</p>}
          <button type="submit" className="teacher-primary" disabled={busy}>
            {busy ? 'Please wait…' : signingUp ? 'Create teacher account' : 'Sign in'}
          </button>
        </form>
        <button
          type="button"
          className="teacher-text-button"
          onClick={() => setMode(signingUp ? 'login' : 'signup')}
        >
          {signingUp ? 'Already have an account? Sign in' : 'Need an account? Create one'}
        </button>
      </div>
    </main>
  )
}
