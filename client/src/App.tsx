import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import projectBanner from './assets/project-banner.avif'
import brandLogo from './assets/oriva-mark.svg'
import './App.css'

type Profile = { name?: string; email?: string; profile_pic_key?: string | null }
type Workspace = { id: number; name: string; role: 'owner' | 'editor' | 'viewer' }
type Project = { id: number; name: string; description: string | null; status: 'active' | 'inactive' | 'pending' | 'completed'; createdAt: string }
type Task = { id: number; projectId: number; title: string; description: string | null; status: 'done' | 'cancelled' | 'on progress'; createdAt: string }
type WorkspaceOverview = Workspace & { projectCount: number; activeProjectCount: number; completedProjectCount: number; taskCount: number; inProgressTaskCount: number; completedTaskCount: number; cancelledTaskCount: number }
type DashboardOverview = {
  summary: { workspaceCount: number; projectCount: number; activeProjectCount: number; completedProjectCount: number; taskCount: number; inProgressTaskCount: number; completedTaskCount: number; cancelledTaskCount: number }
  workspaces: WorkspaceOverview[]
  recentProjects: { id: number; workspaceId: number; workspaceName: string; name: string; status: Project['status'] | null; createdAt: string | null }[]
  recentTasks: { id: number; projectId: number; projectName: string; workspaceId: number; workspaceName: string; title: string; status: Task['status'] | null; createdAt: string | null }[]
}
type WorkspaceMember = { workspaceId: number; userId: number; name: string | null; role: Workspace['role'] }
type WorkspaceInvitation = { id: number; email: string; role: 'editor' | 'viewer'; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; createdAt: string }
type ApiResponse = { token?: string; message?: string; data?: Profile; error?: { message?: string } }

const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || (import.meta.env.DEV ? 'http://localhost:4000' : window.location.origin)

function ListSkeleton({ kind }: { kind: 'projects' | 'tasks' }) {
  return <div role="status" aria-label={`Loading ${kind}`} className={`list-skeleton list-skeleton-${kind}`}>
    <span className="skeleton-sr-only">Loading {kind}…</span>
    {[0, 1, 2].map((item) => <div className="skeleton-item" key={item} aria-hidden="true"><span /><span /><span /></div>)}
  </div>
}

type DropdownOption<T extends string> = { value: T; label: string }
function CustomDropdown<T extends string>({ value, options, onChange, label, className = '', disabled = false }: { value: T; options: DropdownOption<T>[]; onChange: (value: T) => void; label: string; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selectedIndex = options.findIndex((option) => option.value === value)
  const current = options[selectedIndex]

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  useEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]')?.focus()
  }, [open])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || [])]
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    } else if (open && items.length && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const active = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next]?.focus()
    } else if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      setOpen(true)
    }
  }

  return <div className={`custom-dropdown ${className}`} ref={rootRef} onKeyDown={onKeyDown}>
    <button ref={triggerRef} type="button" className="custom-dropdown-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((wasOpen) => !wasOpen)}>
      <span>{current?.label || value}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open && <div className="custom-dropdown-menu" role="listbox" aria-label={label}>{options.map((option) => <button type="button" role="option" aria-selected={option.value === value} className="custom-dropdown-option" key={option.value} onClick={() => { onChange(option.value); setOpen(false); triggerRef.current?.focus() }}>{option.label}</button>)}</div>}
  </div>
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const body = await response.text()
    let parsed: ApiResponse | undefined
    try {
      parsed = JSON.parse(body) as ApiResponse
    } catch { /* Some endpoints return plain text errors. */ }
    throw new Error(parsed?.error?.message || parsed?.message || body || 'Request failed. Please try again.')
  }
  if (response.status === 204) return {} as T
  return response.json() as Promise<T>
}

let refreshSessionPromise: Promise<ApiResponse> | null = null

type SidebarIconName = 'home' | 'folder' | 'users' | 'search' | 'plus' | 'settings' | 'help' | 'logout'

function SidebarIcon({ name }: { name: SidebarIconName }) {
  return <svg className="sidebar-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {name === 'home' && <path d="M20 19v-8.5a1 1 0 0 0-.4-.8l-7-5.25a1 1 0 0 0-1.2 0l-7 5.25a1 1 0 0 0-.4.8V19a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'folder' && <path d="M3 6a2 2 0 0 1 2-2h3.93a2 2 0 0 1 1.664.89l.812 1.22A2 2 0 0 0 13.07 7H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'users' && <><circle cx="9" cy="9" r="4" stroke="currentColor" strokeWidth="2" /><path d="M16 19c0-3.314-3.134-6-7-6s-7 2.686-7 6m13-6a4 4 0 1 0-3-6.646M22 19c0-3.314-3.134-6-7-6-.807 0-2.103-.293-3-1.235" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></>}
    {name === 'search' && <path d="m20 20-4.05-4.05m0 0a7 7 0 1 0-9.9-9.9 7 7 0 0 0 9.9 9.9z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'plus' && <path d="M5 12h7m7 0h-7m0 0V5m0 7v7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'settings' && <><path d="M14 21h-4l-.551-2.48a6.991 6.991 0 0 1-1.819-1.05l-2.424.763-2-3.464 1.872-1.718a7.055 7.055 0 0 1 0-2.1L3.206 9.232l2-3.464 2.424.763A6.992 6.992 0 0 1 9.45 5.48L10 3h4l.551 2.48a6.992 6.992 0 0 1 1.819 1.05l2.424-.763 2 3.464-1.872 1.718a7.05 7.05 0 0 1 0 2.1l1.872 1.718-2 3.464-2.424-.763a6.99 6.99 0 0 1-1.819 1.052L14 21z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" /></>}
    {name === 'help' && <><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" /><path d="M12 12a2 2 0 1 0-2-2m2 5h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></>}
    {name === 'logout' && <path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8m4-9-4-4m4 4-4 4m4-4H9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
}

function PasswordVisibilityButton({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return <button className="password-visibility" type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={onToggle}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2.7" stroke="currentColor" strokeWidth="1.8" />
      {!visible && <path d="m4 4 16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  </button>
}

function refreshSessionOnce() {
  if (!refreshSessionPromise) {
    refreshSessionPromise = request<ApiResponse>('/auth/refresh', { method: 'POST' })
      .finally(() => { refreshSessionPromise = null })
  }
  return refreshSessionPromise
}

function App() {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(() => window.location.pathname === '/accept-invitation' ? 'Sign in or create an account with the email address that was invited.' : '')
  const [error, setError] = useState('')
  const googlePopup = useRef<Window | null>(null)
  const resetToken = new URLSearchParams(window.location.search).get('token')
  const invitationToken = new URLSearchParams(window.location.search).get('token')
  const onInvitationPage = window.location.pathname === '/accept-invitation'

  useEffect(() => {
    const handleGoogleMessage = (event: MessageEvent) => {
      if (event.origin !== API_ORIGIN || event.source !== googlePopup.current || event.data?.type !== 'ORIVA_GOOGLE_SIGN_IN_SUCCESS' || typeof event.data.token !== 'string') return
      setToken(event.data.token)
      setError('')
      setNotice('Signed in with Google.')
      googlePopup.current = null
      window.removeEventListener('message', handleGoogleMessage)
    }
    window.addEventListener('message', handleGoogleMessage)
    return () => window.removeEventListener('message', handleGoogleMessage)
  }, [])

  useEffect(() => {
    let cancelled = false
    refreshSessionOnce()
      .then((result) => { if (!cancelled && result.token) setToken(result.token) })
      .catch(() => { /* No refresh cookie is normal before the first sign-in. */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    request<{ data: Profile }>('/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setProfile(result.data) })
      .catch(() => { if (!cancelled) setProfile(null) })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    if (!token || !profile?.profile_pic_key) { setAvatarUrl(''); return }
    let cancelled = false
    let objectUrl = ''
    fetch('/api/me/profile-picture', { credentials: 'include', headers: { Authorization: `Bearer ${token}` } })
      .then((response) => { if (!response.ok) throw new Error('Picture unavailable'); return response.blob() })
      .then((blob) => { if (!cancelled) { objectUrl = URL.createObjectURL(blob); setAvatarUrl(objectUrl) } })
      .catch(() => { if (!cancelled) setAvatarUrl('') })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [token, profile?.profile_pic_key])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'forgot') {
        const result = await request<ApiResponse>('/auth/forgot-password', {
          method: 'POST', body: JSON.stringify({ email }),
        })
        setNotice(result.message || 'If an account exists with that email, we’ll send a reset link.')
      } else if (mode === 'signup') {
        if (password !== confirmPassword) throw new Error('Your passwords do not match.')
        await request<ApiResponse>('/users', {
          method: 'POST', body: JSON.stringify({ name, email, password }),
        })
        setMode('login')
        setPassword('')
        setConfirmPassword('')
        setNotice('Your account is ready. Sign in to continue.')
      } else {
        const result = await request<ApiResponse>('/login', {
          method: 'POST', body: JSON.stringify({ email, password }),
        })
        if (!result.token) throw new Error('Sign-in succeeded but no access token was returned.')
        setToken(result.token)
        setNotice('You’re signed in.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function signInWithGoogle() {
    setError('')
    setNotice('')
    googlePopup.current = window.open('/api/auth/google', 'oriva-google-sign-in', 'popup,width=520,height=680')
    if (!googlePopup.current) setError('Your browser blocked the sign-in window. Allow pop-ups and try again.')
  }

  async function signOut() {
    try { await request('/auth/logout', { method: 'POST' }) } catch { /* Clear local state even if the session already expired. */ }
    setToken(null)
    setProfile(null)
    setNotice('You’ve signed out.')
  }

  function finishPasswordChange() {
    setToken(null)
    setProfile(null)
    setMode('login')
    setNotice('Password changed. Sign in again with your new password.')
  }

  if (window.location.pathname === '/reset-password') return <PasswordResetPage token={resetToken} />
  if (onInvitationPage && token) return <InvitationAcceptPage token={invitationToken} accessToken={token} />
  if (token) return <Dashboard token={token} profile={profile} avatarUrl={avatarUrl} onSignOut={signOut} onProfileUpdate={setProfile} onPasswordChanged={finishPasswordChange} />

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark"><img src={brandLogo} alt="" /></span>oriva</a>
        <span className="topbar-note">A calmer way to move work forward</span>
      </header>

      <section className="auth-layout">
        <div className="story-panel">
          <img className="auth-banner" src={projectBanner} alt="Abstract blue geometric shapes" />
          <div className="banner-shade" />
          <a className="brand banner-brand" href="/" aria-label="Oriva home"><span className="brand-mark"><img src={brandLogo} alt="" /></span>oriva</a>
          <div className="banner-copy"><h1>Turn plans into<br /><em>progress.</em></h1><span>Keep your projects, tasks, and team connected in one workspace.</span></div>
          <span className="banner-copyright">© 2026 Oriva</span>
        </div>

        <div className="form-panel">
          <div className="form-wrap">
            <>
                <div className="form-heading">
                  <p className="eyebrow">{mode === 'login' ? 'WELCOME BACK' : mode === 'signup' ? 'GET STARTED' : 'ACCOUNT RECOVERY'}</p>
                  <h2>{mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create your account' : 'Reset your password'}</h2>
                  <p className="form-description">{mode === 'login' ? 'Continue to your Oriva workspace.' : mode === 'signup' ? 'Create an account to bring your work together.' : 'We’ll email you a link if an account matches.'}</p>
                </div>
                {mode === 'login' && <button className="google-button" type="button" onClick={signInWithGoogle}><GoogleIcon />Continue with Google</button>}
                {mode === 'login' && <div className="divider"><span>or continue with email</span></div>}
                <form onSubmit={submit} className="auth-form">
                  {mode === 'signup' && <>
                    <label htmlFor="name">Your name</label>
                    <input id="name" type="text" autoComplete="name" placeholder="How should we call you?" value={name} onChange={(e) => setName(e.target.value)} minLength={5} required />
                  </>}
                  <label htmlFor="email">Email address</label>
                  <input id="email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  {mode !== 'forgot' && <>
                    {mode === 'login' && <div className="password-label"><label htmlFor="password">Password</label><button type="button" className="text-button" onClick={() => { setMode('forgot'); setError(''); setNotice('') }}>Forgot password?</button></div>}
                    {mode === 'signup' && <label htmlFor="password">Password</label>}
                    <div className="password-input-wrap"><input id="password" type={passwordVisible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /><PasswordVisibilityButton visible={passwordVisible} onToggle={() => setPasswordVisible((value) => !value)} /></div>
                  </>}
                  {mode === 'signup' && <>
                    <label htmlFor="confirm-password">Confirm password</label>
                    <div className="password-input-wrap"><input id="confirm-password" type={confirmPasswordVisible ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter your password again" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required /><PasswordVisibilityButton visible={confirmPasswordVisible} onToggle={() => setConfirmPasswordVisible((value) => !value)} /></div>
                  </>}
                  {error && <p className="feedback error" role="alert">{error}</p>}
                  {notice && <p className="feedback success" role="status">{notice}</p>}
                  <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</button>
                </form>
                {mode === 'login' && <p className="account-switch">New to Oriva? <button className="text-button" onClick={() => { setMode('signup'); setError(''); setNotice('') }}>Create an account</button></p>}
                {mode !== 'login' && <button className="back-button" onClick={() => { setMode('login'); setError(''); setNotice('') }}>← Back to sign in</button>}
                <p className="legal-note">By continuing, you agree to keep your team’s work in good hands.</p>
            </>
          </div>
        </div>
      </section>
    </main>
  )
}

function Dashboard({ token, profile, avatarUrl, onSignOut, onProfileUpdate, onPasswordChanged }: { token: string; profile: Profile | null; avatarUrl: string; onSignOut: () => void; onProfileUpdate: (profile: Profile) => void; onPasswordChanged: () => void }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [settledProjectsId, setSettledProjectsId] = useState<number | null>(null)
  const [settledTasksKey, setSettledTasksKey] = useState('')
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<'workspace' | 'editWorkspace' | 'project' | 'editProject' | 'task' | 'editTask' | null>(null)
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)
  const [workspaceName, setWorkspaceName] = useState('')
  const [workspaceToDelete, setWorkspaceToDelete] = useState<Workspace | null>(null)
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [projectStatus, setProjectStatus] = useState<Project['status']>('active')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<'dashboard' | 'workspaces' | 'settings' | 'people'>('dashboard')
  const [activeSection, setActiveSection] = useState<'home' | 'workspace' | 'projects'>('home')
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    request<{ data: Workspace[] }>('/workspaces', { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => {
        if (cancelled) return
        setWorkspaces(result.data)
        setSelectedId((current) => current && result.data.some((item) => item.id === current) ? current : result.data[0]?.id ?? null)
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load workspaces.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    if (!selectedId || view !== 'dashboard' || activeSection === 'home') return
    let cancelled = false
    request<{ data: Project[] }>(`/workspaces/${selectedId}/projects`, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setProjects(result.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load projects.') })
      .finally(() => { if (!cancelled) setSettledProjectsId(selectedId) })
    return () => { cancelled = true }
  }, [selectedId, token, view, activeSection])

  useEffect(() => {
    if (!selectedId || !selectedProject || view !== 'dashboard') return
    let cancelled = false
    request<{ data: Task[] }>(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks`, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setTasks(result.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load tasks.') })
      .finally(() => { if (!cancelled) setSettledTasksKey(`${selectedId}:${selectedProject.id}`) })
    return () => { cancelled = true }
  }, [selectedId, selectedProject, token, view])

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      const result = await request<{ data: Workspace }>('/workspaces', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: workspaceName }) })
      const newWorkspace: Workspace = { id: result.data.id, name: result.data.name, role: 'owner' }
      setWorkspaces((current) => [...current, newWorkspace]); setSettledProjectsId(null); setProjects([]); setSettledTasksKey(''); setTasks([]); setSelectedProject(null); setSelectedId(result.data.id); setView('dashboard'); setActiveSection('workspace'); setWorkspaceName(''); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create workspace.') }
    finally { setSaving(false) }
  }

  async function updateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId) return
    setSaving(true); setError('')
    try {
      const result = await request<{ data: { id: number; name: string } }>(`/workspaces/${selectedId}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: workspaceName }) })
      setWorkspaces((current) => current.map((workspace) => workspace.id === selectedId ? { ...workspace, name: result.data.name } : workspace))
      setWorkspaceName(''); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not rename workspace.') }
    finally { setSaving(false) }
  }

  async function deleteWorkspace() {
    if (!workspaceToDelete) return
    setSaving(true); setError('')
    try {
      await request(`/workspaces/${workspaceToDelete.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      const remaining = workspaces.filter((workspace) => workspace.id !== workspaceToDelete.id)
      setWorkspaces(remaining); setWorkspaceToDelete(null); setSelectedProject(null); setSettledProjectsId(null); setProjects([]); setSettledTasksKey(''); setTasks([])
      if (selectedId === workspaceToDelete.id) { setSelectedId(remaining[0]?.id ?? null); setView('workspaces'); setActiveSection('workspace') }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete workspace.') }
    finally { setSaving(false) }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId) return
    setSaving(true); setError('')
    try {
      const result = await request<{ data: Project }>(`/workspaces/${selectedId}/projects`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: projectName, description: projectDescription || undefined, status: projectStatus }) })
      setProjects((current) => [...current, result.data]); setProjectName(''); setProjectDescription(''); setProjectStatus('active'); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create project.') }
    finally { setSaving(false) }
  }

  async function updateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId || !selectedProject) return
    setSaving(true); setError('')
    try {
      const result = await request<{ data: Project }>(`/workspaces/${selectedId}/projects/${selectedProject.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: projectName, description: projectDescription || null, status: projectStatus }) })
      setSelectedProject(result.data); setProjects((current) => current.map((project) => project.id === result.data.id ? result.data : project)); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update project.') }
    finally { setSaving(false) }
  }

  async function deleteProject() {
    if (!selectedId || !projectToDelete || selectedWorkspace?.role !== 'owner') return
    setSaving(true); setError('')
    try {
      await request(`/workspaces/${selectedId}/projects/${projectToDelete.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      setProjects((current) => current.filter((project) => project.id !== projectToDelete.id))
      if (selectedProject?.id === projectToDelete.id) setSelectedProject(null)
      setProjectToDelete(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete project.') }
    finally { setSaving(false) }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId || !selectedProject) return
    setSaving(true); setError('')
    try {
      const result = await request<{ data: Task }>(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ title: taskTitle, description: taskDescription || undefined, status: 'on progress' }) })
      setTasks((current) => [...current, result.data]); setTaskTitle(''); setTaskDescription(''); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create task.') }
    finally { setSaving(false) }
  }

  async function updateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId || !selectedProject || !editingTask) return
    setSaving(true); setError('')
    try {
      const result = await request<{ data: Task }>(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks/${editingTask.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ title: taskTitle, description: taskDescription || null }) })
      setTasks((current) => current.map((task) => task.id === result.data.id ? result.data : task)); setEditingTask(null); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update task.') }
    finally { setSaving(false) }
  }

  async function updateTaskStatus(task: Task, status: Task['status']) {
    if (!selectedId || !selectedProject || selectedWorkspace?.role === 'viewer') return
    setError('')
    try {
      const result = await request<{ data: Task }>(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks/${task.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) })
      setTasks((current) => current.map((item) => item.id === task.id ? result.data : item))
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update task.') }
  }

  async function deleteTask(task: Task) {
    if (!selectedId || !selectedProject || selectedWorkspace?.role === 'viewer') return
    setError(''); setSaving(true)
    try {
      await request(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks/${task.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      setTasks((current) => current.filter((item) => item.id !== task.id))
      setTaskToDelete(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete task.') }
    finally { setSaving(false) }
  }

  const selectedWorkspace = workspaces.find((workspace) => workspace.id === selectedId)
  const firstName = profile?.name?.split(' ')[0]
  const filteredWorkspaces = workspaces.filter((workspace) => workspace.name.toLowerCase().includes(workspaceSearch.trim().toLowerCase()))

  function showWorkspace() {
    setView('workspaces')
    setActiveSection('workspace')
    setSelectedProject(null)
    setSettledTasksKey(''); setTasks([])
  }

  return (
    <main className={`dashboard-shell ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <button className="sidebar-backdrop" aria-label="Close navigation menu" tabIndex={sidebarOpen ? 0 : -1} onClick={() => setSidebarOpen(false)} />
      <aside className="sidebar" id="dashboard-navigation" aria-label="Main navigation" aria-hidden={!sidebarOpen && window.matchMedia('(max-width: 900px)').matches}>
        <a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark"><img src={brandLogo} alt="" /></span>oriva</a>
        <label className="sidebar-search"><SidebarIcon name="search" /><input aria-label="Search workspaces" placeholder="Search workspaces" value={workspaceSearch} onFocus={showWorkspace} onChange={(event) => { setWorkspaceSearch(event.target.value); setView('workspaces'); setActiveSection('workspace') }} /></label>
        <section className="sidebar-group">
          <div className="sidebar-label">WORKFLOW</div>
          <nav className="sidebar-navigation" aria-label="Workflow">
            <button className={`sidebar-nav-link ${view === 'dashboard' && !selectedProject && activeSection === 'home' ? 'active' : ''}`} aria-current={view === 'dashboard' && !selectedProject && activeSection === 'home' ? 'page' : undefined} onClick={() => { setView('dashboard'); setActiveSection('home'); setSelectedProject(null); setSettledTasksKey(''); setTasks([]); setError(''); setSidebarOpen(false) }}><SidebarIcon name="home" />Home</button>
            <button className={`sidebar-nav-link ${view === 'workspaces' || view === 'dashboard' && activeSection === 'workspace' ? 'active' : ''}`} aria-current={view === 'workspaces' || view === 'dashboard' && activeSection === 'workspace' ? 'page' : undefined} onClick={() => { showWorkspace(); setSidebarOpen(false) }}><SidebarIcon name="folder" />Workspace</button>
            {selectedId && <button className={`sidebar-nav-link ${view === 'people' ? 'active' : ''}`} aria-current={view === 'people' ? 'page' : undefined} onClick={() => { setView(view === 'people' ? 'dashboard' : 'people'); setSelectedProject(null); setActiveSection('workspace'); setError(''); setSidebarOpen(false) }}><SidebarIcon name="users" />Collaborators</button>}
          </nav>
        </section>
        <button className="add-workspace sidebar-create-workspace" onClick={() => { setSidebarOpen(false); setModal('workspace') }}><SidebarIcon name="plus" /> Create workspace</button>
        <div className="sidebar-bottom">
          <button className={`user-chip ${view === 'settings' ? 'active' : ''}`} aria-current={view === 'settings' ? 'page' : undefined} aria-label="Open account settings" onClick={() => { setView('settings'); setSelectedProject(null); setError('') }}><span className="user-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : firstName?.slice(0, 1).toUpperCase() || 'A'}</span><span className="user-chip-copy"><strong>{profile?.name || 'Your account'}</strong><small>{profile?.email || ''}</small></span><SidebarIcon name="settings" /></button>
          <button className="signout-button" onClick={onSignOut}><SidebarIcon name="logout" /> Sign out</button>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar"><button className="sidebar-toggle" aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={sidebarOpen} aria-controls="dashboard-navigation" onClick={() => setSidebarOpen((open) => !open)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button><div className="breadcrumb">{view === 'settings' ? 'Account' : view === 'people' ? 'Workspace' : activeSection === 'home' ? 'Home' : 'Workspace'} <span>/</span> <strong>{view === 'settings' ? 'Settings' : view === 'people' ? selectedWorkspace?.name || 'Overview' : activeSection === 'home' ? 'Overview' : selectedWorkspace?.name || 'Overview'}</strong></div><div className="topbar-actions"><button className="top-user" onClick={() => { setView('settings'); setSelectedProject(null); setError(''); setSidebarOpen(false) }} aria-label="Open account settings" title="Account settings">{avatarUrl ? <img src={avatarUrl} alt="" /> : firstName?.slice(0, 1).toUpperCase() || 'A'}</button></div></header>
        <div className="dashboard-content">
          {view === 'workspaces' ? <section className="workspace-directory"><div className="dashboard-welcome"><div><p className="eyebrow">YOUR TEAM SPACES</p><h1>Workspaces</h1><p className="dashboard-subtitle">Choose a workspace to see its projects and team.</p></div><button className="new-project-button" onClick={() => setModal('workspace')}><SidebarIcon name="plus" /> Create workspace</button></div>{error && <p className="dashboard-error" role="alert">{error}</p>}{filteredWorkspaces.length === 0 ? <div className="projects-empty"><strong>{workspaceSearch ? 'No matching workspaces' : 'No workspaces yet'}</strong><p>{workspaceSearch ? 'Try another search.' : 'Create a workspace to organize projects and teammates.'}</p>{!workspaceSearch && <button className="text-button" onClick={() => setModal('workspace')}>Create workspace</button>}</div> : <div className="workspace-directory-list">{filteredWorkspaces.map((workspace) => <button className={`workspace-directory-card ${workspace.id === selectedId ? 'selected' : ''}`} key={workspace.id} onClick={() => { setSelectedId(workspace.id); setView('dashboard'); setActiveSection('workspace'); setSelectedProject(null); setSettledProjectsId(null); setProjects([]); setSettledTasksKey(''); setTasks([]); setError('') }}><span className="workspace-directory-avatar" aria-hidden="true"><SidebarIcon name="folder" /></span><span className="workspace-directory-copy"><strong>{workspace.name}</strong><small>{workspace.role}</small></span><span className="workspace-directory-arrow">→</span></button>)}</div>}</section> : view === 'settings' ? <AccountSettings key={`${profile?.name || ''}-${profile?.email || ''}`} token={token} profile={profile} onProfileUpdate={onProfileUpdate} onPasswordChanged={onPasswordChanged} /> : view === 'people' && selectedWorkspace && selectedId ? <WorkspacePeople key={`${selectedWorkspace.id}-${selectedWorkspace.role}`} token={token} workspaceId={selectedId} workspaceName={selectedWorkspace.name} role={selectedWorkspace.role} onRoleChange={(role) => setWorkspaces((current) => current.map((workspace) => workspace.id === selectedId ? { ...workspace, role } : workspace))} /> : view === 'dashboard' && activeSection === 'home' ? <HomeOverview token={token} firstName={firstName} onOpenWorkspace={(workspace) => { setWorkspaces((current) => current.some((item) => item.id === workspace.id) ? current : [...current, workspace]); setSelectedId(workspace.id); setView('dashboard'); setActiveSection('workspace'); setSelectedProject(null); setSettledProjectsId(null); setProjects([]); setSettledTasksKey(''); setTasks([]); setError('') }} onCreateWorkspace={() => setModal('workspace')} /> : selectedProject ? <>
            <button className="back-projects" onClick={() => { setSelectedProject(null); setActiveSection('projects'); setSettledTasksKey(''); setTasks([]); setError('') }}>← Back to projects</button>
            <div className="dashboard-welcome project-detail-welcome"><div><h1>{selectedProject.name}</h1><p className="dashboard-subtitle">{selectedProject.description || 'Keep the next steps clear and moving.'}</p></div><div className="project-detail-actions">{selectedWorkspace?.role !== 'viewer' && <><button className="subtle-button" onClick={() => { setProjectName(selectedProject.name); setProjectDescription(selectedProject.description || ''); setProjectStatus(selectedProject.status); setModal('editProject') }}>Edit project</button><button className="new-project-button" onClick={() => setModal('task')}><span>＋</span> New task</button></>}{selectedWorkspace?.role === 'owner' && <button className="outline-danger-button" onClick={() => { setProjectToDelete(selectedProject); setError('') }}>Delete project</button>}</div></div>
            {error && <p className="dashboard-error" role="alert">{error}</p>}
            {settledTasksKey === `${selectedId}:${selectedProject.id}` && <><div className="task-summary"><article><span>ALL TASKS</span><strong>{tasks.length}</strong></article><article><span>IN PROGRESS</span><strong>{tasks.filter((task) => task.status === 'on progress').length}</strong></article><article><span>DONE</span><strong>{tasks.filter((task) => task.status === 'done').length}</strong></article></div>
            <div className="section-heading task-section-heading"><div><p className="eyebrow">PROJECT WORK</p><h2>Tasks</h2></div><span className="project-count">{tasks.length} total</span></div></>}
            {settledTasksKey !== `${selectedId}:${selectedProject.id}` ? <ListSkeleton kind="tasks" /> : tasks.length === 0 ? <div className="projects-empty"><span className="empty-project-icon">✓</span><div><strong>No tasks yet</strong><p>Add the first task to break this project into clear next steps.</p></div>{selectedWorkspace?.role !== 'viewer' && <button className="text-button" onClick={() => setModal('task')}>Add task</button>}</div> : <div className="task-list">{tasks.map((task) => <article className="task-list-row" key={task.id}><span className={`task-status-mark task-${task.status.replace(' ', '-')}`}>{task.status === 'done' ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : task.status === 'cancelled' ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="m9 9 6 6m0-6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg> : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span><div className="task-copy"><strong>{task.title}</strong><p>{task.description || 'No task details'}</p></div><CustomDropdown className={`task-status-select task-status-${task.status.replace(' ', '-')}`} label={`Status for ${task.title}`} value={task.status} disabled={selectedWorkspace?.role === 'viewer'} onChange={(status) => updateTaskStatus(task, status)} options={[{ value: 'on progress', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'cancelled', label: 'Cancelled' }]} />{selectedWorkspace?.role !== 'viewer' && <><button className="edit-task" aria-label={`Edit ${task.title}`} onClick={() => { setEditingTask(task); setTaskTitle(task.title); setTaskDescription(task.description || ''); setError(''); setModal('editTask') }}>Edit</button><button className="delete-task" aria-label={`Delete ${task.title}`} title="Delete task" onClick={() => { setTaskToDelete(task); setError('') }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button></>}</article>)}</div>}
          </> : <>
          <div className="dashboard-welcome"><div><p className="eyebrow">YOUR TEAM’S HOME BASE</p><h1>{firstName ? `Good to see you, ${firstName}.` : 'Welcome to Oriva.'}</h1><p className="dashboard-subtitle">A clear view of what your team is moving forward.</p></div>{selectedId && <div className="workspace-actions">{selectedWorkspace?.role === 'owner' && <><button className="subtle-button" onClick={() => { setWorkspaceName(selectedWorkspace.name); setModal('editWorkspace') }}>Edit workspace</button><button className="outline-danger-button" onClick={() => setWorkspaceToDelete(selectedWorkspace)}>Delete workspace</button></>}{selectedWorkspace?.role !== 'viewer' && <button className="new-project-button" onClick={() => setModal('project')}><span>＋</span> New project</button>}</div>}</div>

          {error && <p className="dashboard-error" role="alert">{error}</p>}
          {loading ? <div className="dashboard-loading">Loading your workspaces…</div> : workspaces.length === 0 ? (
            <div className="dashboard-empty"><div className="empty-icon">⌂</div><h2>Create your first workspace</h2><p>Workspaces keep your projects and teammates organized.</p><button className="new-project-button" onClick={() => setModal('workspace')}>Create a workspace <span>↗</span></button></div>
          ) : (
            <>
              <div className="overview-stats"><article><span>WORKSPACE</span><strong>{selectedWorkspace?.name}</strong><small>Your shared place to plan and deliver</small></article><article><span>YOUR ROLE</span><strong className="role-value">{selectedWorkspace?.role || 'member'}</strong><small>Access level in this workspace</small></article><article><span>PROJECTS</span><strong>{settledProjectsId === selectedId ? projects.length : '…'}</strong><small>{projects.length === 1 ? 'Project in this workspace' : 'Projects in this workspace'}</small></article></div>
              <div id="projects-section" className="section-heading"><div><p className="eyebrow">PLAN AND TRACK</p><h2>Projects</h2></div>{selectedWorkspace && <span className="project-count">{projects.length} total</span>}</div>
              {settledProjectsId !== selectedId ? <ListSkeleton kind="projects" /> : projects.length === 0 ? <div className="projects-empty"><span className="empty-project-icon">↗</span><div><strong>Nothing on the board yet</strong><p>Create a project to give your team a shared goal to work toward.</p></div><button className="text-button" onClick={() => setModal('project')}>Create project</button></div> : <div className="project-grid">{projects.map((project) => <button className="project-card project-card-button" key={project.id} onClick={() => { setSelectedProject(project); setActiveSection('projects'); setSettledTasksKey(''); setTasks([]); setError('') }}><div className="project-card-top"><span className={`status-pill status-${project.status}`}>{project.status}</span><span className="project-dots">•••</span></div><h3>{project.name}</h3><p>{project.description || 'No description yet. Add a short note about this project.'}</p><div className="project-card-footer"><span>PROJECT {String(project.id).padStart(3, '0')}</span><span>{new Date(project.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div></button>)}</div>}
            </>
          )}
          </>}
        </div>
      </section>

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setEditingTask(null) } }}><form className="modal-card" onSubmit={modal === 'workspace' ? createWorkspace : modal === 'editWorkspace' ? updateWorkspace : modal === 'project' ? createProject : modal === 'editProject' ? updateProject : modal === 'editTask' ? updateTask : createTask}><button className="modal-close" type="button" aria-label="Close" onClick={() => { setModal(null); setEditingTask(null) }}>×</button><p className="eyebrow">{modal === 'workspace' ? 'MAKE SPACE FOR THE TEAM' : modal === 'editWorkspace' ? 'WORKSPACE SETTINGS' : modal === 'task' ? 'A CLEAR NEXT STEP' : modal === 'editTask' ? 'UPDATE TASK DETAILS' : modal === 'editProject' ? 'UPDATE PROJECT DETAILS' : 'START SOMETHING NEW'}</p><h2>{modal === 'workspace' ? 'Create a workspace' : modal === 'editWorkspace' ? 'Edit workspace' : modal === 'task' ? 'Add a task' : modal === 'editTask' ? 'Edit task' : modal === 'editProject' ? 'Edit project' : 'Create a project'}</h2><p className="form-description">{modal === 'workspace' || modal === 'editWorkspace' ? 'A workspace brings your team and projects together.' : modal === 'task' || modal === 'editTask' ? `${modal === 'task' ? 'Add a task to' : 'Update a task in'} ${selectedProject?.name || 'this project'}.` : modal === 'editProject' ? 'Update the project details for your team.' : `Add a project to ${selectedWorkspace?.name || 'your workspace'}.`}</p><label htmlFor="item-name">{modal === 'workspace' || modal === 'editWorkspace' ? 'Workspace name' : modal === 'task' || modal === 'editTask' ? 'Task title' : 'Project name'}</label><input id="item-name" autoFocus value={modal === 'workspace' || modal === 'editWorkspace' ? workspaceName : modal === 'task' || modal === 'editTask' ? taskTitle : projectName} onChange={(event) => modal === 'workspace' || modal === 'editWorkspace' ? setWorkspaceName(event.target.value) : modal === 'task' || modal === 'editTask' ? setTaskTitle(event.target.value) : setProjectName(event.target.value)} minLength={modal === 'workspace' || modal === 'editWorkspace' ? 1 : modal === 'task' || modal === 'editTask' ? 3 : 3} maxLength={modal === 'task' || modal === 'editTask' ? 50 : 100} required placeholder={modal === 'workspace' || modal === 'editWorkspace' ? 'e.g. Product team' : modal === 'task' || modal === 'editTask' ? 'e.g. Review the homepage' : 'e.g. Website refresh'} />{modal !== 'workspace' && <><label htmlFor="project-description">Description <span className="optional-label">Optional</span></label><textarea id="project-description" maxLength={255} value={modal === 'task' || modal === 'editTask' ? taskDescription : projectDescription} onChange={(event) => modal === 'task' || modal === 'editTask' ? setTaskDescription(event.target.value) : setProjectDescription(event.target.value)} placeholder={modal === 'task' || modal === 'editTask' ? 'Add a little context for this task.' : 'What does this project aim to achieve?'} /></>}{modal === 'project' || modal === 'editProject' ? <><label htmlFor="project-status">Status</label><CustomDropdown className="project-status-select" label="Project status" value={projectStatus} onChange={setProjectStatus} options={[{ value: 'active', label: 'Active' }, { value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }, { value: 'inactive', label: 'Inactive' }]} /></> : null}{error && <p className="feedback error" role="alert">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? 'Saving…' : modal === 'workspace' ? 'Create workspace' : modal === 'editWorkspace' ? 'Save workspace' : modal === 'task' ? 'Add task' : modal === 'editTask' || modal === 'editProject' ? 'Save changes' : 'Create project'}<span>↗</span></button></form></div>}
      {workspaceToDelete && <div className="modal-backdrop confirm-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-workspace-title" aria-describedby="delete-workspace-description"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="delete-workspace-title">Delete this workspace?</h2><p id="delete-workspace-description" className="form-description">“{workspaceToDelete.name}” and its projects and tasks will be permanently deleted. This cannot be undone.</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" type="button" autoFocus onClick={() => { setWorkspaceToDelete(null); setError('') }}>Keep workspace</button><button className="danger-button" type="button" disabled={saving} onClick={deleteWorkspace}>{saving ? 'Deleting…' : 'Delete workspace'}</button></div></section></div>}
      {taskToDelete && <div className="modal-backdrop confirm-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-task-title" aria-describedby="delete-task-description"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="delete-task-title">Delete this task?</h2><p id="delete-task-description" className="form-description">“{taskToDelete.title}” will be permanently removed from this project.</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" type="button" autoFocus onClick={() => { setTaskToDelete(null); setError('') }}>Keep task</button><button className="danger-button" type="button" disabled={saving} onClick={() => deleteTask(taskToDelete)}>{saving ? 'Deleting…' : 'Delete task'}</button></div></section></div>}
      {projectToDelete && <div className="modal-backdrop confirm-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title" aria-describedby="delete-project-description"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="delete-project-title">Delete this project?</h2><p id="delete-project-description" className="form-description">“{projectToDelete.name}” can only be deleted after its tasks are removed.</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" type="button" autoFocus onClick={() => { setProjectToDelete(null); setError('') }}>Keep project</button><button className="danger-button" type="button" disabled={saving} onClick={deleteProject}>{saving ? 'Deleting…' : 'Delete project'}</button></div></section></div>}
    </main>
  )
}

function HomeOverviewSkeleton() {
  return <div role="status" aria-label="Loading your overview" className="home-overview-skeleton">
    <span className="skeleton-sr-only">Loading your overview…</span>
    <div aria-hidden="true">
      <div className="home-stat-grid">
        {Array.from({ length: 6 }, (_, index) => <div className="skeleton-item home-skeleton-stat" key={index}><span /><span /><span /></div>)}
      </div>
      <div className="home-analytics-grid">
        {[0, 1].map((item) => <div className="skeleton-item home-skeleton-chart" key={item}><span /><span /><span /></div>)}
      </div>
      <div className="home-lower-grid">
        {[0, 1].map((item) => <div className="skeleton-item home-skeleton-list" key={item}><span /><span /><span /><span /></div>)}
      </div>
    </div>
  </div>
}

function HomeOverview({ token, firstName, onOpenWorkspace, onCreateWorkspace }: { token: string; firstName?: string; onOpenWorkspace: (workspace: WorkspaceOverview) => void; onCreateWorkspace: () => void }) {
  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    request<{ data: DashboardOverview }>('/workspaces/overview', { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setOverview(result.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load your dashboard.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token])

  const summary = overview?.summary
  const projectCompletion = summary?.projectCount ? Math.round(summary.completedProjectCount / summary.projectCount * 100) : 0
  const taskCompletion = summary?.taskCount ? Math.round(summary.completedTaskCount / summary.taskCount * 100) : 0

  return <section className="home-overview">
    <div className="dashboard-welcome home-welcome">
      <div><p className="eyebrow">YOUR TEAM’S HOME BASE</p><h1>{firstName ? `Good to see you, ${firstName}.` : 'Welcome to Oriva.'}</h1><p className="dashboard-subtitle">A clear view of your workspaces, projects, and team progress.</p></div>
      <button className="new-project-button" onClick={onCreateWorkspace}><SidebarIcon name="plus" /> Create workspace</button>
    </div>
    {error && <p className="dashboard-error" role="alert">{error}</p>}
    {loading ? <HomeOverviewSkeleton /> : overview && <>
      {overview.workspaces.length === 0 ? <div className="home-empty"><span className="empty-project-icon"><SidebarIcon name="folder" /></span><div><strong>Your work starts with a workspace</strong><p>Create one to bring projects, tasks, and teammates together.</p></div><button className="new-project-button" onClick={onCreateWorkspace}><SidebarIcon name="plus" /> Create workspace</button></div> : <>
        <div className="home-stat-grid">
          <HomeStat label="Workspaces" value={summary?.workspaceCount ?? 0} icon="workspace" />
          <HomeStat label="Active projects" value={summary?.activeProjectCount ?? 0} icon="projects" />
          <HomeStat label="Completed projects" value={summary?.completedProjectCount ?? 0} icon="complete" />
          <HomeStat label="All tasks" value={summary?.taskCount ?? 0} icon="tasks" />
          <HomeStat label="Tasks in progress" value={summary?.inProgressTaskCount ?? 0} icon="progress" />
          <HomeStat label="Tasks completed" value={summary?.completedTaskCount ?? 0} icon="complete" />
        </div>

        <div className="home-analytics-grid">
          <article className="home-analytics-card">
            <div className="home-card-heading"><div><p className="eyebrow">PROJECT HEALTH</p><h2>Project completion</h2></div><span>{projectCompletion}%</span></div>
            <div className="home-progress-track" role="img" aria-label={`${projectCompletion}% of projects completed`}><span style={{ width: `${projectCompletion}%` }} /></div>
            <div className="home-chart-legend"><span><i className="legend-active" />{summary?.activeProjectCount ?? 0} active</span><span><i className="legend-complete" />{summary?.completedProjectCount ?? 0} completed</span><span>{summary?.projectCount ?? 0} total</span></div>
          </article>
          <article className="home-analytics-card">
            <div className="home-card-heading"><div><p className="eyebrow">TASK HEALTH</p><h2>Task completion</h2></div><span>{taskCompletion}%</span></div>
            <div className="home-progress-track task-progress-track" role="img" aria-label={`${taskCompletion}% of tasks completed`}><span style={{ width: `${taskCompletion}%` }} /></div>
            <div className="home-chart-legend"><span><i className="legend-progress" />{summary?.inProgressTaskCount ?? 0} in progress</span><span><i className="legend-complete" />{summary?.completedTaskCount ?? 0} completed</span><span><i className="legend-cancelled" />{summary?.cancelledTaskCount ?? 0} cancelled</span><span>{summary?.taskCount ?? 0} total</span></div>
          </article>
        </div>

        <div className="home-lower-grid">
          <section className="home-section-card">
            <div className="section-heading"><div><p className="eyebrow">YOUR TEAM SPACES</p><h2>Workspaces</h2></div><span className="project-count">{overview.workspaces.length} total</span></div>
            <div className="home-workspace-list">{overview.workspaces.map((workspace) => <button className="home-workspace-row" key={workspace.id} onClick={() => onOpenWorkspace(workspace)}><span className="home-workspace-icon"><SidebarIcon name="folder" /></span><span className="home-workspace-copy"><strong>{workspace.name}</strong><small>{workspace.role} · {workspace.projectCount} {workspace.projectCount === 1 ? 'project' : 'projects'} · {workspace.taskCount} {workspace.taskCount === 1 ? 'task' : 'tasks'}</small></span><span className="home-workspace-arrow">→</span></button>)}</div>
          </section>

          <section className="home-section-card">
            <div className="section-heading"><div><p className="eyebrow">RECENT ACTIVITY</p><h2>Latest tasks</h2></div></div>
            {overview.recentTasks.length === 0 ? <div className="home-activity-empty">Tasks from your projects will appear here.</div> : <div className="home-recent-task-list">{overview.recentTasks.map((task) => <article className="home-recent-task" key={`${task.projectId}-${task.id}`}><span className={`home-task-indicator home-task-${task.status === 'done' ? 'done' : task.status === 'cancelled' ? 'cancelled' : 'progress'}`} /><div className="home-recent-task-copy"><strong>{task.title}</strong><small>{task.projectName} · {task.workspaceName}</small></div><span className="home-task-status">{task.status === 'done' ? 'Done' : task.status === 'cancelled' ? 'Cancelled' : 'In progress'}</span></article>)}</div>}
          </section>

          {overview.recentProjects.length > 0 && <section className="home-project-section home-section-card"><div className="section-heading"><div><p className="eyebrow">RECENT WORK</p><h2>Projects</h2></div><span className="project-count">{overview.recentProjects.length} recent</span></div><div className="home-project-list">{overview.recentProjects.map((project) => <button className="home-project-row" key={project.id} onClick={() => { const workspace = overview.workspaces.find((item) => item.id === project.workspaceId); if (workspace) onOpenWorkspace(workspace) }}><span className="home-project-icon"><SidebarIcon name="folder" /></span><span className="home-project-copy"><strong>{project.name}</strong><small>{project.workspaceName}</small></span><span className={`status-pill status-${project.status || 'inactive'}`}>{project.status || 'inactive'}</span></button>)}</div></section>}
        </div>
      </>}
    </>}
  </section>
}

function HomeStat({ label, value, icon }: { label: string; value: number; icon: 'workspace' | 'projects' | 'complete' | 'tasks' | 'progress' }) {
  return <article className="home-stat-card"><span className={`home-stat-icon home-stat-icon-${icon}`} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none">{icon === 'workspace' ? <path d="M3.5 7.5h6l2 2h9v8.25A2.25 2.25 0 0 1 18.25 20h-12.5A2.25 2.25 0 0 1 3.5 17.75V7.5Zm0 2h17" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /> : icon === 'projects' ? <><rect x="4" y="4" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.7" /><rect x="14" y="4" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.7" /><rect x="4" y="14" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.7" /><rect x="14" y="14" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.7" /></> : icon === 'complete' ? <><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" /><path d="m8.5 12 2.3 2.3 4.8-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></> : icon === 'progress' ? <><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" /><path d="M12 7v5l3.2 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></> : <><path d="M7 4.5h8l4 4v11H7a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M15 4.5v4h4M9 12h6m-6 3.5h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>}</svg></span><div className="home-stat-copy"><span className="home-stat-label">{label}</span><strong>{value}</strong></div></article>
}

function PeopleListSkeleton({ label }: { label: string }) {
  return <div className="people-list people-skeleton" role="status" aria-label={`Loading ${label}`}>
    <span className="skeleton-sr-only">Loading {label}…</span>
    {[0, 1, 2].map((item) => <div className="people-skeleton-row" aria-hidden="true" key={item}>
      <div className="skeleton-item people-skeleton-avatar" />
      <div className="skeleton-item people-skeleton-copy"><span /><span /></div>
      <div className="skeleton-item people-skeleton-role" />
    </div>)}
  </div>
}

function WorkspacePeople({ token, workspaceId, workspaceName, role, onRoleChange }: { token: string; workspaceId: number; workspaceName: string; role: Workspace['role']; onRoleChange: (role: Workspace['role']) => void }) {
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  const [invitations, setInvitations] = useState<WorkspaceInvitation[]>([])
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState<{ kind: 'remove' | 'transfer'; member: WorkspaceMember } | { kind: 'revoke'; invitation: WorkspaceInvitation } | null>(null)
  const [acting, setActing] = useState(false)

  useEffect(() => {
    let cancelled = false
    const startedAt = performance.now()
    let revealTimer: ReturnType<typeof setTimeout> | undefined
    const memberRequest = request<{ data: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`, { headers: { Authorization: `Bearer ${token}` } })
    const inviteRequest = role === 'owner' ? request<{ data: WorkspaceInvitation[] }>(`/workspaces/${workspaceId}/invitations`, { headers: { Authorization: `Bearer ${token}` } }) : Promise.resolve({ data: [] as WorkspaceInvitation[] })
    Promise.all([memberRequest, inviteRequest]).then(([memberResult, inviteResult]) => {
      if (cancelled) return
      setMembers(memberResult.data); setInvitations(inviteResult.data)
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load workspace members.') })
      .finally(() => {
        if (cancelled) return
        const remaining = Math.max(0, 250 - (performance.now() - startedAt))
        revealTimer = setTimeout(() => { if (!cancelled) setLoading(false) }, remaining)
      })
    return () => { cancelled = true; clearTimeout(revealTimer) }
  }, [token, workspaceId, role])

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSending(true); setError(''); setNotice('')
    try {
      const result = await request<{ data: WorkspaceInvitation }>(`/workspaces/${workspaceId}/invitations`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ email, role: inviteRole }) })
      setInvitations((current) => [result.data, ...current]); setEmail(''); setNotice(`Invitation sent to ${result.data.email}.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not send invitation.') }
    finally { setSending(false) }
  }

  async function changeRole(member: WorkspaceMember, nextRole: 'editor' | 'viewer') {
    setError(''); setNotice('')
    try {
      const result = await request<{ data: WorkspaceMember }>(`/workspaces/${workspaceId}/members/${member.userId}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ role: nextRole }) })
      setMembers((current) => current.map((item) => item.userId === member.userId ? result.data : item)); setNotice(`${member.name || 'Member'} is now an ${nextRole}.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not change member role.') }
  }

  async function confirmAction() {
    if (!action) return
    setActing(true); setError('')
    try {
      if (action.kind === 'remove') {
        await request(`/workspaces/${workspaceId}/members/${action.member.userId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
        setMembers((current) => current.filter((member) => member.userId !== action.member.userId))
        setNotice(`${action.member.name || 'Member'} was removed from the workspace.`)
      } else if (action.kind === 'revoke') {
        await request(`/workspaces/${workspaceId}/invitations/${action.invitation.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
        setInvitations((current) => current.map((invite) => invite.id === action.invitation.id ? { ...invite, revokedAt: new Date().toISOString() } : invite))
        setNotice(`Invitation to ${action.invitation.email} was revoked.`)
      } else {
        const result = await request<{ data: unknown }>(`/workspaces/${workspaceId}/ownership-transfer`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ newOwnerId: action.member.userId }) })
        void result
        setMembers((current) => current.map((member) => member.userId === action.member.userId ? { ...member, role: 'owner' } : member.role === 'owner' ? { ...member, role: 'editor' } : member))
        onRoleChange('editor')
        setNotice(`Ownership was transferred to ${action.member.name || 'the selected member'}.`)
      }
      setAction(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'That action could not be completed.') }
    finally { setActing(false) }
  }

  function invitationStatus(invitation: WorkspaceInvitation) {
    if (invitation.acceptedAt) return 'Accepted'
    if (invitation.revokedAt) return 'Revoked'
    if (new Date(invitation.expiresAt) <= new Date()) return 'Expired'
    return 'Pending'
  }

  return <section className="people-page">
    <div className="people-heading"><div><p className="eyebrow">WORKSPACE / {workspaceName.toUpperCase()}</p><h1>Members & invitations</h1><p className="dashboard-subtitle">Manage who can work in this workspace.</p></div><span className="role-chip">{role}</span></div>
    {error && !action && <p className="dashboard-error" role="alert">{error}</p>}{notice && <p className="feedback success" role="status">{notice}</p>}
    {role === 'owner' && <form className="invite-panel" onSubmit={sendInvitation}><div><p className="eyebrow">GROW YOUR TEAM</p><h2>Invite someone</h2><p>They’ll join as an editor or viewer after accepting their email invitation.</p></div><div className="invite-controls"><input type="email" aria-label="Teammate email" placeholder="teammate@example.com" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /><CustomDropdown className="invite-role-select" label="Choose member role" value={inviteRole} onChange={setInviteRole} options={[{ value: 'editor', label: 'Editor' }, { value: 'viewer', label: 'Viewer' }]} /><button className="new-project-button" disabled={sending}>{sending ? 'Sending…' : 'Send invite'}</button></div>{error && <p className="feedback error" role="alert">{error}</p>}</form>}
    <div className="people-section-heading"><div><p className="eyebrow">PEOPLE</p><h2>Workspace members</h2></div><span>{loading ? '…' : `${members.length} members`}</span></div>
    {loading ? <PeopleListSkeleton label="members" /> : <div className="people-list">{members.map((member) => <article className="person-row" key={member.userId}><span className="person-avatar">{member.name?.slice(0, 1).toUpperCase() || '?'}</span><div className="person-info"><strong>{member.name || 'Oriva member'}</strong><small>{member.userId === members.find((item) => item.role === 'owner')?.userId ? 'Workspace owner' : `Member · ID ${member.userId}`}</small></div>{role === 'owner' && member.role !== 'owner' ? <><CustomDropdown className="member-role-select" label={`Role for ${member.name || 'member'}`} value={member.role} onChange={(nextRole) => changeRole(member, nextRole)} options={[{ value: 'editor', label: 'Editor' }, { value: 'viewer', label: 'Viewer' }]} /><button className="person-action" onClick={() => setAction({ kind: 'transfer', member })}>Make owner</button><button className="person-remove" aria-label={`Remove ${member.name || 'member'}`} onClick={() => { setError(''); setAction({ kind: 'remove', member }) }}>×</button></> : <span className={`member-role role-${member.role}`}>{member.role}</span>}</article>)}</div>}
    {role === 'owner' && <><div className="people-section-heading invitation-section-heading"><div><p className="eyebrow">PENDING ACCESS</p><h2>Invitations</h2></div><span>{loading ? '…' : `${invitations.filter((invite) => invitationStatus(invite) === 'Pending').length} pending`}</span></div>{loading ? <PeopleListSkeleton label="invitations" /> : <div className="people-list">{invitations.length === 0 ? <p className="people-empty">No invitations yet. Invitations you send will appear here.</p> : invitations.map((invitation) => { const status = invitationStatus(invitation); return <article className="person-row invitation-row" key={invitation.id}><span className="person-avatar invite-avatar">✉</span><div className="person-info"><strong>{invitation.email}</strong><small>Invited as {invitation.role} · expires {new Date(invitation.expiresAt).toLocaleDateString()}</small></div><span className={`invite-status invite-${status.toLowerCase()}`}>{status}</span>{status === 'Pending' && <button className="person-action revoke-action" onClick={() => { setError(''); setAction({ kind: 'revoke', invitation }) }}>Revoke</button>}</article>})}</div>}</>}
    {action && <div className="modal-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="people-confirm-title"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="people-confirm-title">{action.kind === 'remove' ? 'Remove this member?' : action.kind === 'revoke' ? 'Revoke this invitation?' : 'Transfer workspace ownership?'}</h2><p className="form-description">{action.kind === 'remove' ? `${action.member.name || 'This member'} will lose access to ${workspaceName}.` : action.kind === 'revoke' ? `${action.invitation.email} will no longer be able to use this invitation.` : `${action.member.name || 'This member'} becomes the owner. You will become an editor.`}</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" autoFocus onClick={() => { setAction(null); setError('') }}>Cancel</button><button className="danger-button" disabled={acting} onClick={confirmAction}>{acting ? 'Working…' : action.kind === 'remove' ? 'Remove member' : action.kind === 'revoke' ? 'Revoke invitation' : 'Transfer ownership'}</button></div></section></div>}
  </section>
}

function AccountSettings({ token, profile, onProfileUpdate, onPasswordChanged }: { token: string; profile: Profile | null; onProfileUpdate: (profile: Profile) => void; onPasswordChanged: () => void }) {
  const [name, setName] = useState(profile?.name || '')
  const [email, setEmail] = useState(profile?.email || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [profileNotice, setProfileNotice] = useState('')
  const [pictureBusy, setPictureBusy] = useState(false)
  const [pictureError, setPictureError] = useState('')
  const [pictureNotice, setPictureNotice] = useState('')
  const [pictureUrl, setPictureUrl] = useState('')

  useEffect(() => {
    if (!profile?.profile_pic_key) { setPictureUrl(''); return }
    let objectUrl = ''
    let cancelled = false
    fetch('/api/me/profile-picture', { credentials: 'include', headers: { Authorization: `Bearer ${token}` } })
      .then((response) => { if (!response.ok) throw new Error('Picture unavailable'); return response.blob() })
      .then((blob) => { if (!cancelled) { objectUrl = URL.createObjectURL(blob); setPictureUrl(objectUrl) } })
      .catch(() => { if (!cancelled) setPictureUrl('') })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [profile?.profile_pic_key, token])

  async function uploadPicture(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { setPictureError('Choose an image file.'); return }
    if (file.size > 5 * 1024 * 1024) { setPictureError('Profile picture must be 5 MB or smaller.'); return }
    setPictureBusy(true); setPictureError(''); setPictureNotice('')
    try {
      const body = new FormData()
      body.append('profilePic', file)
      const response = await fetch(`/api/me/profile-picture`, { method: 'PATCH', credentials: 'include', headers: { Authorization: `Bearer ${token}` }, body })
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as ApiResponse
        throw new Error(result.error?.message || 'Could not upload your profile picture.')
      }
      const result = await response.json() as { data: Profile }
      onProfileUpdate(result.data)
      setPictureUrl(URL.createObjectURL(file))
      setPictureNotice('Your profile picture has been updated.')
    } catch (err) { setPictureError(err instanceof Error ? err.message : 'Could not upload your profile picture.') }
    finally { setPictureBusy(false) }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSavingProfile(true); setProfileError(''); setProfileNotice('')
    try {
      const result = await request<{ data: Profile }>('/me', { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name, email }) })
      onProfileUpdate(result.data)
      setProfileNotice('Your profile has been updated.')
    } catch (err) { setProfileError(err instanceof Error ? err.message : 'Could not update your profile.') }
    finally { setSavingProfile(false) }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPasswordError('')
    if (newPassword !== confirmPassword) { setPasswordError('Your new passwords do not match.'); return }
    setSavingPassword(true)
    try {
      await request('/me/password', { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ currentPassword, newPassword }) })
      onPasswordChanged()
    } catch (err) { setPasswordError(err instanceof Error ? err.message : 'Could not change your password.') }
    finally { setSavingPassword(false) }
  }

  return <section className="settings-page">
    <div className="settings-heading"><p className="eyebrow">YOUR ACCOUNT</p><h1>Account settings</h1><p className="dashboard-subtitle">Manage your profile and sign-in details.</p></div>
    <form className="settings-card" onSubmit={saveProfile}>
      <div className="settings-card-heading"><div><h2>Profile</h2><p>Update the name and email associated with your account.</p></div><span className="settings-icon">◎</span></div>
      {pictureUrl && <img className="profile-picture-preview" src={pictureUrl} alt="Your profile picture" />}
      <label htmlFor="profile-picture">Profile picture</label><input id="profile-picture" type="file" accept="image/*" onChange={uploadPicture} disabled={pictureBusy} />
      <p className="settings-help">Choose an image up to 5 MB.</p>
      {pictureError && <p className="feedback error" role="alert">{pictureError}</p>}{pictureNotice && <p className="feedback success" role="status">{pictureNotice}</p>}
      <label htmlFor="profile-name">Name</label><input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} minLength={5} maxLength={30} autoComplete="name" required />
      <label htmlFor="profile-email">Email address</label><input id="profile-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} autoComplete="email" required />
      {profileError && <p className="feedback error" role="alert">{profileError}</p>}{profileNotice && <p className="feedback success" role="status">{profileNotice}</p>}
      <button className="primary-button settings-submit" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}<span>↗</span></button>
    </form>
    <form className="settings-card" onSubmit={changePassword}>
      <div className="settings-card-heading"><div><h2>Password</h2><p>After changing your password, you’ll need to sign in again.</p></div><span className="settings-icon">⌑</span></div>
      <label htmlFor="current-password">Current password</label><input id="current-password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" minLength={8} required />
      <label htmlFor="new-password">New password</label><input id="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required />
      <label htmlFor="confirm-new-password">Confirm new password</label><input id="confirm-new-password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required />
      {passwordError && <p className="feedback error" role="alert">{passwordError}</p>}
      <button className="primary-button settings-submit" disabled={savingPassword}>{savingPassword ? 'Updating…' : 'Change password'}<span>↗</span></button>
    </form>
  </section>
}

function InvitationAcceptPage({ token, accessToken }: { token: string | null; accessToken: string }) {
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)

  async function accept() {
    if (!token) { setError('This invitation link is missing its token. Ask the workspace owner to send another invitation.'); return }
    setError(''); setBusy(true)
    try {
      await request('/invitations/accept', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ token }) })
      setAccepted(true)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not accept this invitation.') }
    finally { setBusy(false) }
  }

  return <main className="reset-page"><a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark"><img src={brandLogo} alt="" /></span>oriva</a><section className="reset-card"><div className="success-icon">{accepted ? '✓' : '♧'}</div><p className="eyebrow">WORKSPACE INVITATION</p><h1>{accepted ? 'You’re on the team' : 'Join a workspace'}</h1><p className="form-description">{accepted ? 'Your invitation was accepted. Open Oriva to see the workspace.' : 'Accept this invitation to join the workspace. Make sure you’re signed in with the email address that received it.'}</p>{error && <p className="feedback error" role="alert">{error}</p>}{accepted ? <a className="primary-button reset-link" href="/">Open Oriva <span>↗</span></a> : <><button className="primary-button" disabled={busy} onClick={accept}>{busy ? 'Joining…' : 'Accept invitation'}<span>↗</span></button><a className="reset-back-link" href="/">← Back to Oriva</a></>}</section></main>
}

function PasswordResetPage({ token }: { token: string | null }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    if (!token) { setError('This reset link is missing its token. Request a new link and try again.'); return }
    if (password !== confirmPassword) { setError('Your passwords do not match.'); return }
    setBusy(true)
    try {
      await request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword: password }) })
      setComplete(true)
    } catch (err) { setError(err instanceof Error ? err.message : 'This reset link could not be used. Request a new one and try again.') }
    finally { setBusy(false) }
  }

  return <main className="reset-page"><a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark"><img src={brandLogo} alt="" /></span>oriva</a><section className="reset-card"><div className="success-icon">{complete ? '✓' : '⌑'}</div><p className="eyebrow">ACCOUNT RECOVERY</p><h1>{complete ? 'Password updated' : 'Choose a new password'}</h1><p className="form-description">{complete ? 'Your password has been reset. Sign in with your new password to continue.' : 'Choose a new password for your Oriva account.'}</p>{complete ? <a className="primary-button reset-link" href="/">Back to sign in <span>↗</span></a> : <form className="auth-form reset-form" onSubmit={submit}><label htmlFor="reset-new-password">New password</label><input id="reset-new-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><label htmlFor="reset-confirm-password">Confirm new password</label><input id="reset-confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" />{error && <p className="feedback error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? 'Updating…' : 'Reset password'}<span>↗</span></button><a className="reset-back-link" href="/">← Back to sign in</a></form>}</section><p className="reset-footnote">Reset links expire after 15 minutes and can only be used once.</p></main>
}

function GoogleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="google-icon"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.07 46.98 31.9 46.98 24.55Z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a24 24 0 0 0 0 21.58l7.98-6.2Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.13 1.43-4.86 2.28-8.18 2.28-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.2C6.51 42.62 14.62 48 24 48Z"/></svg>
}

export default App
