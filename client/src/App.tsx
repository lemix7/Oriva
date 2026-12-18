import { useEffect, useRef, useState, type FormEvent } from 'react'
import projectBanner from './assets/project-banner.avif'
import './App.css'

type Profile = { name?: string; email?: string }
type Workspace = { id: number; name: string; role: 'owner' | 'editor' | 'viewer' }
type Project = { id: number; name: string; description: string | null; status: 'active' | 'inactive' | 'pending' | 'completed'; createdAt: string }
type Task = { id: number; projectId: number; title: string; description: string | null; status: 'done' | 'cancelled' | 'on progress'; createdAt: string }
type WorkspaceMember = { workspaceId: number; userId: number; name: string | null; role: Workspace['role'] }
type WorkspaceInvitation = { id: number; email: string; role: 'editor' | 'viewer'; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; createdAt: string }
type ApiResponse = { token?: string; message?: string; data?: Profile; error?: { message?: string } }

const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || 'http://localhost:4000'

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
  const [token, setToken] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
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
  if (token) return <Dashboard token={token} profile={profile} onSignOut={signOut} onProfileUpdate={setProfile} onPasswordChanged={finishPasswordChange} />

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark">o</span>oriva</a>
        <span className="topbar-note">A calmer way to move work forward</span>
      </header>

      <section className="auth-layout">
        <div className="story-panel">
          <img className="auth-banner" src={projectBanner} alt="Abstract blue geometric shapes" />
          <div className="banner-shade" />
          <a className="brand banner-brand" href="/" aria-label="Oriva home"><span className="brand-mark">o</span>oriva</a>
          <div className="banner-copy"><p>YOUR WORK, IN GOOD FLOW</p><h1>Make room for<br /><em>great work.</em></h1><span>Projects, people, and next steps — together in one thoughtful workspace.</span></div>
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
                    <input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
                  </>}
                  {mode === 'signup' && <>
                    <label htmlFor="confirm-password">Confirm password</label>
                    <input id="confirm-password" type="password" autoComplete="new-password" placeholder="Enter your password again" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
                  </>}
                  {error && <p className="feedback error" role="alert">{error}</p>}
                  {notice && <p className="feedback success" role="status">{notice}</p>}
                  <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}<span aria-hidden="true">↗</span></button>
                </form>
                {mode === 'login' && <p className="account-switch">New to Oriva? <button className="text-button" onClick={() => { setMode('signup'); setError(''); setNotice('') }}>Create an account</button></p>}
                {mode !== 'login' && <button className="back-button" onClick={() => { setMode('login'); setError(''); setNotice('') }}>← Back to sign in</button>}
                <p className="legal-note">By continuing, you agree to keep your team’s work in good hands.</p>
            </>
          </div>
          <footer className="form-footer"><span>© 2026 Oriva</span><a href="mailto:support@oriva.app">Need help?</a></footer>
        </div>
      </section>
    </main>
  )
}

function Dashboard({ token, profile, onSignOut, onProfileUpdate, onPasswordChanged }: { token: string; profile: Profile | null; onSignOut: () => void; onProfileUpdate: (profile: Profile) => void; onPasswordChanged: () => void }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<'workspace' | 'project' | 'editProject' | 'task' | 'editTask' | null>(null)
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)
  const [workspaceName, setWorkspaceName] = useState('')
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [projectStatus, setProjectStatus] = useState<Project['status']>('active')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<'dashboard' | 'settings' | 'people'>('dashboard')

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
    if (!selectedId) return
    let cancelled = false
    request<{ data: Project[] }>(`/workspaces/${selectedId}/projects`, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setProjects(result.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load projects.') })
    return () => { cancelled = true }
  }, [selectedId, token])

  useEffect(() => {
    if (!selectedId || !selectedProject) return
    let cancelled = false
    request<{ data: Task[] }>(`/workspaces/${selectedId}/projects/${selectedProject.id}/tasks`, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => { if (!cancelled) setTasks(result.data) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load tasks.') })
    return () => { cancelled = true }
  }, [selectedId, selectedProject, token])

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      const result = await request<{ data: Workspace }>('/workspaces', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: workspaceName }) })
      const newWorkspace: Workspace = { id: result.data.id, name: result.data.name, role: 'owner' }
      setWorkspaces((current) => [...current, newWorkspace]); setProjects([]); setTasks([]); setSelectedProject(null); setSelectedId(result.data.id); setWorkspaceName(''); setModal(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create workspace.') }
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

  return (
    <main className="dashboard-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark">o</span>oriva</a>
        <div className="sidebar-label">YOUR WORKSPACES</div>
        <nav className="workspace-nav" aria-label="Workspaces">
          {workspaces.map((workspace) => <button key={workspace.id} className={`workspace-link ${workspace.id === selectedId ? 'selected' : ''}`} onClick={() => { setSelectedId(workspace.id); setSelectedProject(null); setProjects([]); setTasks([]); setError('') }}><span className="workspace-avatar">{workspace.name.slice(0, 1).toUpperCase()}</span><span className="workspace-link-name">{workspace.name}</span></button>)}
        </nav>
        {selectedId && <button className={`people-nav-link ${view === 'people' ? 'active' : ''}`} onClick={() => { setView(view === 'people' ? 'dashboard' : 'people'); setSelectedProject(null); setError('') }}><span>♧</span> Members & invitations</button>}
        <button className="add-workspace" onClick={() => setModal('workspace')}><span>＋</span> Add workspace</button>
        <div className="sidebar-bottom"><div className="user-chip"><span className="user-avatar">{firstName?.slice(0, 1).toUpperCase() || 'A'}</span><span><strong>{profile?.name || 'Your account'}</strong><small>{profile?.email || ''}</small></span></div><button className={`account-settings-link ${view === 'settings' ? 'active' : ''}`} aria-current={view === 'settings' ? 'page' : undefined} onClick={() => { setView(view === 'settings' ? 'dashboard' : 'settings'); setSelectedProject(null); setError('') }}><span className="account-settings-icon" aria-hidden="true">⚙</span><span>Account settings</span><span className="account-settings-arrow" aria-hidden="true">›</span></button><button className="signout-button" onClick={onSignOut}>Sign out</button></div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>{selectedWorkspace?.name || 'Overview'}</strong></div><div className="topbar-actions"><span className="online-dot" /> All changes saved <button className="top-user" onClick={onSignOut} aria-label="Sign out">{firstName?.slice(0, 1).toUpperCase() || 'A'}</button></div></header>
        <div className="dashboard-content">
          {view === 'settings' ? <AccountSettings key={`${profile?.name || ''}-${profile?.email || ''}`} token={token} profile={profile} onProfileUpdate={onProfileUpdate} onPasswordChanged={onPasswordChanged} /> : view === 'people' && selectedWorkspace && selectedId ? <WorkspacePeople key={`${selectedWorkspace.id}-${selectedWorkspace.role}`} token={token} workspaceId={selectedId} workspaceName={selectedWorkspace.name} role={selectedWorkspace.role} onRoleChange={(role) => setWorkspaces((current) => current.map((workspace) => workspace.id === selectedId ? { ...workspace, role } : workspace))} /> : selectedProject ? <>
            <button className="back-projects" onClick={() => { setSelectedProject(null); setTasks([]); setError('') }}>← Back to projects</button>
            <div className="dashboard-welcome project-detail-welcome"><div><p className="eyebrow">{selectedWorkspace?.name || 'WORKSPACE'} / PROJECT</p><h1>{selectedProject.name}</h1><p className="dashboard-subtitle">{selectedProject.description || 'Keep the next steps clear and moving.'}</p></div><div className="project-detail-actions">{selectedWorkspace?.role !== 'viewer' && <><button className="subtle-button" onClick={() => { setProjectName(selectedProject.name); setProjectDescription(selectedProject.description || ''); setProjectStatus(selectedProject.status); setModal('editProject') }}>Edit project</button><button className="new-project-button" onClick={() => setModal('task')}><span>＋</span> New task</button></>}{selectedWorkspace?.role === 'owner' && <button className="outline-danger-button" onClick={() => { setProjectToDelete(selectedProject); setError('') }}>Delete project</button>}</div></div>
            {error && <p className="dashboard-error" role="alert">{error}</p>}
            <div className="task-summary"><article><span>ALL TASKS</span><strong>{tasks.length}</strong></article><article><span>IN PROGRESS</span><strong>{tasks.filter((task) => task.status === 'on progress').length}</strong></article><article><span>DONE</span><strong>{tasks.filter((task) => task.status === 'done').length}</strong></article></div>
            <div className="section-heading task-section-heading"><div><p className="eyebrow">PROJECT WORK</p><h2>Tasks</h2></div><span className="project-count">{tasks.length} total</span></div>
            {tasks.length === 0 ? <div className="projects-empty"><span className="empty-project-icon">✓</span><div><strong>No tasks yet</strong><p>Add the first task to break this project into clear next steps.</p></div>{selectedWorkspace?.role !== 'viewer' && <button className="text-button" onClick={() => setModal('task')}>Add task</button>}</div> : <div className="task-list">{tasks.map((task) => <article className="task-list-row" key={task.id}><span className={`task-status-mark task-${task.status.replace(' ', '-')}`}>{task.status === 'done' ? '✓' : task.status === 'cancelled' ? '×' : '·'}</span><div className="task-copy"><strong>{task.title}</strong><p>{task.description || 'No task details'}</p></div><select aria-label={`Status for ${task.title}`} value={task.status} disabled={selectedWorkspace?.role === 'viewer'} onChange={(event) => updateTaskStatus(task, event.target.value as Task['status'])}><option value="on progress">In progress</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select>{selectedWorkspace?.role !== 'viewer' && <><button className="edit-task" aria-label={`Edit ${task.title}`} onClick={() => { setEditingTask(task); setTaskTitle(task.title); setTaskDescription(task.description || ''); setError(''); setModal('editTask') }}>Edit</button><button className="delete-task" aria-label={`Delete ${task.title}`} onClick={() => { setTaskToDelete(task); setError('') }}>×</button></>}</article>)}</div>}
          </> : <>
          <div className="dashboard-welcome"><div><p className="eyebrow">YOUR TEAM’S HOME BASE</p><h1>{firstName ? `Good to see you, ${firstName}.` : 'Welcome to Oriva.'}</h1><p className="dashboard-subtitle">A clear view of what your team is moving forward.</p></div>{selectedId && <button className="new-project-button" onClick={() => setModal('project')}><span>＋</span> New project</button>}</div>

          {error && <p className="dashboard-error" role="alert">{error}</p>}
          {loading ? <div className="dashboard-loading">Loading your workspaces…</div> : workspaces.length === 0 ? (
            <div className="dashboard-empty"><div className="empty-icon">⌂</div><h2>Create your first workspace</h2><p>Workspaces keep your projects and teammates organized.</p><button className="new-project-button" onClick={() => setModal('workspace')}>Create a workspace <span>↗</span></button></div>
          ) : (
            <>
              <div className="overview-stats"><article><span>WORKSPACE</span><strong>{selectedWorkspace?.name}</strong><small>Your shared place to plan and deliver</small></article><article><span>YOUR ROLE</span><strong className="role-value">{selectedWorkspace?.role || 'member'}</strong><small>Access level in this workspace</small></article><article><span>PROJECTS</span><strong>{projects.length}</strong><small>{projects.length === 1 ? 'Project in this workspace' : 'Projects in this workspace'}</small></article></div>
              <div className="section-heading"><div><p className="eyebrow">PLAN AND TRACK</p><h2>Projects</h2></div>{selectedWorkspace && <span className="project-count">{projects.length} total</span>}</div>
              {projects.length === 0 ? <div className="projects-empty"><span className="empty-project-icon">↗</span><div><strong>Nothing on the board yet</strong><p>Create a project to give your team a shared goal to work toward.</p></div><button className="text-button" onClick={() => setModal('project')}>Create project</button></div> : <div className="project-grid">{projects.map((project) => <button className="project-card project-card-button" key={project.id} onClick={() => { setSelectedProject(project); setTasks([]); setError('') }}><div className="project-card-top"><span className={`status-pill status-${project.status}`}>{project.status}</span><span className="project-dots">•••</span></div><h3>{project.name}</h3><p>{project.description || 'No description yet. Add a short note about this project.'}</p><div className="project-card-footer"><span>PROJECT {String(project.id).padStart(3, '0')}</span><span>{new Date(project.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div></button>)}</div>}
            </>
          )}
          </>}
        </div>
      </section>

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setEditingTask(null) } }}><form className="modal-card" onSubmit={modal === 'workspace' ? createWorkspace : modal === 'project' ? createProject : modal === 'editProject' ? updateProject : modal === 'editTask' ? updateTask : createTask}><button className="modal-close" type="button" aria-label="Close" onClick={() => { setModal(null); setEditingTask(null) }}>×</button><p className="eyebrow">{modal === 'workspace' ? 'MAKE SPACE FOR THE TEAM' : modal === 'task' ? 'A CLEAR NEXT STEP' : modal === 'editTask' ? 'UPDATE TASK DETAILS' : modal === 'editProject' ? 'UPDATE PROJECT DETAILS' : 'START SOMETHING NEW'}</p><h2>{modal === 'workspace' ? 'Create a workspace' : modal === 'task' ? 'Add a task' : modal === 'editTask' ? 'Edit task' : modal === 'editProject' ? 'Edit project' : 'Create a project'}</h2><p className="form-description">{modal === 'workspace' ? 'A workspace brings your team and projects together.' : modal === 'task' || modal === 'editTask' ? `${modal === 'task' ? 'Add a task to' : 'Update a task in'} ${selectedProject?.name || 'this project'}.` : modal === 'editProject' ? 'Update the project details for your team.' : `Add a project to ${selectedWorkspace?.name || 'your workspace'}.`}</p><label htmlFor="item-name">{modal === 'workspace' ? 'Workspace name' : modal === 'task' || modal === 'editTask' ? 'Task title' : 'Project name'}</label><input id="item-name" autoFocus value={modal === 'workspace' ? workspaceName : modal === 'task' || modal === 'editTask' ? taskTitle : projectName} onChange={(event) => modal === 'workspace' ? setWorkspaceName(event.target.value) : modal === 'task' || modal === 'editTask' ? setTaskTitle(event.target.value) : setProjectName(event.target.value)} minLength={modal === 'workspace' ? 1 : modal === 'task' || modal === 'editTask' ? 3 : 3} maxLength={modal === 'task' || modal === 'editTask' ? 50 : 100} required placeholder={modal === 'workspace' ? 'e.g. Product team' : modal === 'task' || modal === 'editTask' ? 'e.g. Review the homepage' : 'e.g. Website refresh'} />{modal !== 'workspace' && <><label htmlFor="project-description">Description <span className="optional-label">Optional</span></label><textarea id="project-description" maxLength={255} value={modal === 'task' || modal === 'editTask' ? taskDescription : projectDescription} onChange={(event) => modal === 'task' || modal === 'editTask' ? setTaskDescription(event.target.value) : setProjectDescription(event.target.value)} placeholder={modal === 'task' || modal === 'editTask' ? 'Add a little context for this task.' : 'What does this project aim to achieve?'} /></>}{modal === 'project' || modal === 'editProject' ? <><label htmlFor="project-status">Status</label><select id="project-status" value={projectStatus} onChange={(event) => setProjectStatus(event.target.value as Project['status'])}><option value="active">Active</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="inactive">Inactive</option></select></> : null}{error && <p className="feedback error" role="alert">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? 'Saving…' : modal === 'workspace' ? 'Create workspace' : modal === 'task' ? 'Add task' : modal === 'editTask' || modal === 'editProject' ? 'Save changes' : 'Create project'}<span>↗</span></button></form></div>}
      {taskToDelete && <div className="modal-backdrop confirm-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-task-title" aria-describedby="delete-task-description"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="delete-task-title">Delete this task?</h2><p id="delete-task-description" className="form-description">“{taskToDelete.title}” will be permanently removed from this project.</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" type="button" autoFocus onClick={() => { setTaskToDelete(null); setError('') }}>Keep task</button><button className="danger-button" type="button" disabled={saving} onClick={() => deleteTask(taskToDelete)}>{saving ? 'Deleting…' : 'Delete task'}</button></div></section></div>}
      {projectToDelete && <div className="modal-backdrop confirm-backdrop" role="presentation"><section className="modal-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title" aria-describedby="delete-project-description"><div className="confirm-icon">!</div><p className="eyebrow">PLEASE CONFIRM</p><h2 id="delete-project-title">Delete this project?</h2><p id="delete-project-description" className="form-description">“{projectToDelete.name}” can only be deleted after its tasks are removed.</p>{error && <p className="feedback error" role="alert">{error}</p>}<div className="confirm-actions"><button className="cancel-button" type="button" autoFocus onClick={() => { setProjectToDelete(null); setError('') }}>Keep project</button><button className="danger-button" type="button" disabled={saving} onClick={deleteProject}>{saving ? 'Deleting…' : 'Delete project'}</button></div></section></div>}
    </main>
  )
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
    const memberRequest = request<{ data: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`, { headers: { Authorization: `Bearer ${token}` } })
    const inviteRequest = role === 'owner' ? request<{ data: WorkspaceInvitation[] }>(`/workspaces/${workspaceId}/invitations`, { headers: { Authorization: `Bearer ${token}` } }) : Promise.resolve({ data: [] as WorkspaceInvitation[] })
    Promise.all([memberRequest, inviteRequest]).then(([memberResult, inviteResult]) => {
      if (cancelled) return
      setMembers(memberResult.data); setInvitations(inviteResult.data)
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load workspace members.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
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
    {role === 'owner' && <form className="invite-panel" onSubmit={sendInvitation}><div><p className="eyebrow">GROW YOUR TEAM</p><h2>Invite someone</h2><p>They’ll join as an editor or viewer after accepting their email invitation.</p></div><div className="invite-controls"><input type="email" aria-label="Teammate email" placeholder="teammate@example.com" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /><select aria-label="Choose member role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'editor' | 'viewer')}><option value="editor">Editor</option><option value="viewer">Viewer</option></select><button className="new-project-button" disabled={sending}>{sending ? 'Sending…' : 'Send invite'}<span>↗</span></button></div>{error && <p className="feedback error" role="alert">{error}</p>}</form>}
    <div className="people-section-heading"><div><p className="eyebrow">PEOPLE</p><h2>Workspace members</h2></div><span>{members.length} members</span></div>
    {loading ? <div className="dashboard-loading">Loading members…</div> : <div className="people-list">{members.map((member) => <article className="person-row" key={member.userId}><span className="person-avatar">{member.name?.slice(0, 1).toUpperCase() || '?'}</span><div className="person-info"><strong>{member.name || 'Oriva member'}</strong><small>{member.userId === members.find((item) => item.role === 'owner')?.userId ? 'Workspace owner' : `Member · ID ${member.userId}`}</small></div>{role === 'owner' && member.role !== 'owner' ? <><select aria-label={`Role for ${member.name || 'member'}`} value={member.role} onChange={(event) => changeRole(member, event.target.value as 'editor' | 'viewer')}><option value="editor">Editor</option><option value="viewer">Viewer</option></select><button className="person-action" onClick={() => setAction({ kind: 'transfer', member })}>Make owner</button><button className="person-remove" aria-label={`Remove ${member.name || 'member'}`} onClick={() => { setError(''); setAction({ kind: 'remove', member }) }}>×</button></> : <span className={`member-role role-${member.role}`}>{member.role}</span>}</article>)}</div>}
    {role === 'owner' && <><div className="people-section-heading invitation-section-heading"><div><p className="eyebrow">PENDING ACCESS</p><h2>Invitations</h2></div><span>{invitations.filter((invite) => invitationStatus(invite) === 'Pending').length} pending</span></div><div className="people-list">{invitations.length === 0 ? <p className="people-empty">No invitations yet. Invitations you send will appear here.</p> : invitations.map((invitation) => { const status = invitationStatus(invitation); return <article className="person-row invitation-row" key={invitation.id}><span className="person-avatar invite-avatar">✉</span><div className="person-info"><strong>{invitation.email}</strong><small>Invited as {invitation.role} · expires {new Date(invitation.expiresAt).toLocaleDateString()}</small></div><span className={`invite-status invite-${status.toLowerCase()}`}>{status}</span>{status === 'Pending' && <button className="person-action revoke-action" onClick={() => { setError(''); setAction({ kind: 'revoke', invitation }) }}>Revoke</button>}</article>})}</div></>}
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

  return <main className="reset-page"><a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark">o</span>oriva</a><section className="reset-card"><div className="success-icon">{accepted ? '✓' : '♧'}</div><p className="eyebrow">WORKSPACE INVITATION</p><h1>{accepted ? 'You’re on the team' : 'Join a workspace'}</h1><p className="form-description">{accepted ? 'Your invitation was accepted. Open Oriva to see the workspace.' : 'Accept this invitation to join the workspace. Make sure you’re signed in with the email address that received it.'}</p>{error && <p className="feedback error" role="alert">{error}</p>}{accepted ? <a className="primary-button reset-link" href="/">Open Oriva <span>↗</span></a> : <><button className="primary-button" disabled={busy} onClick={accept}>{busy ? 'Joining…' : 'Accept invitation'}<span>↗</span></button><a className="reset-back-link" href="/">← Back to Oriva</a></>}</section></main>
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

  return <main className="reset-page"><a className="brand" href="/" aria-label="Oriva home"><span className="brand-mark">o</span>oriva</a><section className="reset-card"><div className="success-icon">{complete ? '✓' : '⌑'}</div><p className="eyebrow">ACCOUNT RECOVERY</p><h1>{complete ? 'Password updated' : 'Choose a new password'}</h1><p className="form-description">{complete ? 'Your password has been reset. Sign in with your new password to continue.' : 'Choose a new password for your Oriva account.'}</p>{complete ? <a className="primary-button reset-link" href="/">Back to sign in <span>↗</span></a> : <form className="auth-form reset-form" onSubmit={submit}><label htmlFor="reset-new-password">New password</label><input id="reset-new-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><label htmlFor="reset-confirm-password">Confirm new password</label><input id="reset-confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" />{error && <p className="feedback error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? 'Updating…' : 'Reset password'}<span>↗</span></button><a className="reset-back-link" href="/">← Back to sign in</a></form>}</section><p className="reset-footnote">Reset links expire after 15 minutes and can only be used once.</p></main>
}

function GoogleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="google-icon"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.07 46.98 31.9 46.98 24.55Z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a24 24 0 0 0 0 21.58l7.98-6.2Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.13 1.43-4.86 2.28-8.18 2.28-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.2C6.51 42.62 14.62 48 24 48Z"/></svg>
}

export default App
