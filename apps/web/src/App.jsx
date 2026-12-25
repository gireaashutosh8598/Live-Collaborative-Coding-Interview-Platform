import { useCallback, useEffect, useState } from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router-dom';

import CollaborativeEditor from './components/CollaborativeEditor.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import { ApiError, apiRequest } from './lib/api.js';

function Layout({ children }) {
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/">CodeTogether</Link>
        <nav className="topbar-nav" aria-label="Main navigation">
          {user ? <Link to="/dashboard">Dashboard</Link> : null}
          {user ? (
            <button className="nav-button" type="button" onClick={logout}>Log out</button>
          ) : (
            <Link to="/login">Log in</Link>
          )}
        </nav>
      </header>
      <main className="page-content">{children}</main>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingCard label="Checking your session…" />;
  }
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}

function LoadingCard({ label = 'Loading…' }) {
  return <section className="panel-card compact-card"><p>{label}</p></section>;
}

function ErrorMessage({ message }) {
  return message ? <p className="error-message" role="alert">{message}</p> : null;
}

function HomePage() {
  const { user } = useAuth();
  return (
    <section className="hero-card">
      <p className="eyebrow">Live technical interviews</p>
      <h1>Collaborate on code while you interview.</h1>
      <p className="hero-copy">
        A focused workspace for interviewers and candidates, built around shared
        editing, clear problem context, and safe execution.
      </p>
      <div className="action-row">
        <Link className="button button-primary" to={user ? '/dashboard' : '/register'}>
          {user ? 'Open dashboard' : 'Create an account'}
        </Link>
        {!user ? <Link className="button button-secondary" to="/login">Log in</Link> : null}
      </div>
      <p className="foundation-note">
        Shared Yjs editing and authenticated room transport are now connected to the workspace.
      </p>
    </section>
  );
}

function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(form);
      navigate(searchParams.get('next') || '/dashboard');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="form-card">
      <p className="eyebrow">Welcome back</p>
      <h1>Log in</h1>
      <form onSubmit={submit} className="form-stack">
        <label>Email<input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>Password<input type="password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
        <ErrorMessage message={error} />
        <button className="button button-primary" disabled={submitting} type="submit">{submitting ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="form-footnote">Need an account? <Link to="/register">Register here</Link>.</p>
    </section>
  );
}

function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'candidate' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register(form);
      navigate('/dashboard');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="form-card">
      <p className="eyebrow">Get started</p>
      <h1>Create an account</h1>
      <form onSubmit={submit} className="form-stack">
        <label>Name<input required minLength="2" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Email<input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>Password<input type="password" required minLength="8" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
        <label>Role
          <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
            <option value="candidate">Candidate</option>
            <option value="interviewer">Interviewer</option>
          </select>
        </label>
        {form.role === 'interviewer' ? <p className="hint">Interviewer registration must be enabled by the server administrator.</p> : null}
        <ErrorMessage message={error} />
        <button className="button button-primary" disabled={submitting} type="submit">{submitting ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="form-footnote">Already registered? <Link to="/login">Log in</Link>.</p>
    </section>
  );
}

function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joinForm, setJoinForm] = useState({ roomCode: '', inviteToken: '' });

  useEffect(() => {
    apiRequest('/api/v1/rooms')
      .then((result) => setRooms(result.rooms))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  async function joinRoom(event) {
    event.preventDefault();
    setError('');
    try {
      const result = await apiRequest('/api/v1/rooms/join', { method: 'POST', body: joinForm });
      navigate(`/rooms/${result.room.roomCode}`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <section className="dashboard-page">
      <div className="page-heading">
        <div><p className="eyebrow">{user.role}</p><h1>Your interviews</h1></div>
        {user.role === 'interviewer' ? (
          <div className="action-row compact-actions">
            <Link className="button button-secondary" to="/problems/create">Create problem</Link>
            <Link className="button button-primary" to="/rooms/create">Create room</Link>
          </div>
        ) : null}
      </div>
      {user.role === 'candidate' ? (
        <form className="join-card" onSubmit={joinRoom}>
          <div><h2>Join an interview</h2><p>Use the room code and invitation token shared by your interviewer.</p></div>
          <div className="inline-fields">
            <input required placeholder="Room code" value={joinForm.roomCode} onChange={(event) => setJoinForm({ ...joinForm, roomCode: event.target.value })} />
            <input required placeholder="Invitation token" value={joinForm.inviteToken} onChange={(event) => setJoinForm({ ...joinForm, inviteToken: event.target.value })} />
            <button className="button button-secondary" type="submit">Join</button>
          </div>
        </form>
      ) : null}
      <ErrorMessage message={error} />
      {loading ? <LoadingCard label="Loading rooms…" /> : null}
      {!loading && rooms.length === 0 ? <div className="empty-card"><h2>No rooms yet</h2><p>Your interview rooms will appear here.</p></div> : null}
      <div className="room-grid">
        {rooms.map((room) => (
          <Link className="room-card" key={room.id} to={`/rooms/${room.roomCode}`}>
            <span className={`status-pill status-${room.status}`}>{room.status}</span>
            <h2>Room {room.roomCode}</h2>
            <p>{room.candidateId ? 'Candidate assigned' : 'Waiting for candidate'}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function CreateRoomPage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState([]);
  const [problemId, setProblemId] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest('/api/v1/problems')
      .then((response) => setProblems(response.problems))
      .catch(() => setProblems([]));
  }, []);

  async function createRoom() {
    setSubmitting(true);
    setError('');
    try {
      const created = await apiRequest('/api/v1/rooms', {
        method: 'POST',
        body: problemId ? { problemId } : {}
      });
      setResult(created);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel-card">
      <p className="eyebrow">Interviewer tools</p>
      <h1>Create an interview room</h1>
      <p className="panel-copy">A unique invitation token will be generated and shown once. Share it only with the intended candidate.</p>
      {!result ? <label className="room-problem-select">Problem
        <select value={problemId} onChange={(event) => setProblemId(event.target.value)}>
          <option value="">No problem assigned yet</option>
          {problems.map((problem) => <option key={problem.id} value={problem.id}>{problem.title} · {problem.difficulty}</option>)}
        </select>
      </label> : null}
      {!result && problems.length === 0 ? <p className="hint">Create a problem first if this room should have an executable task.</p> : null}
      {!result ? <button className="button button-primary" disabled={submitting} onClick={createRoom} type="button">{submitting ? 'Creating…' : 'Create room'}</button> : null}
      <ErrorMessage message={error} />
      {result ? (
        <div className="success-card">
          <p>Room <strong>{result.room.roomCode}</strong> is ready.</p>
          <label>Invitation link<input readOnly value={result.inviteUrl} onFocus={(event) => event.target.select()} /></label>
          <div className="action-row"><Link className="button button-primary" to={`/rooms/${result.room.roomCode}`}>Open room</Link><button className="button button-secondary" type="button" onClick={() => navigator.clipboard.writeText(result.inviteUrl)}>Copy link</button></div>
        </div>
      ) : null}
      <button className="text-button" type="button" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
    </section>
  );
}

function CreateProblemPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: '',
    description: '',
    difficulty: 'easy',
    supportedLanguages: ['javascript', 'cpp'],
    constraints: '',
    sampleInput: '',
    sampleOutput: '',
    evaluationInput: '',
    evaluationOutput: ''
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function update(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  function toggleLanguage(language) {
    setForm((current) => ({
      ...current,
      supportedLanguages: current.supportedLanguages.includes(language)
        ? current.supportedLanguages.filter((item) => item !== language)
        : [...current.supportedLanguages, language]
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/api/v1/problems', {
        method: 'POST',
        body: {
          title: form.title,
          description: form.description,
          difficulty: form.difficulty,
          supportedLanguages: form.supportedLanguages,
          constraints: form.constraints.split('\n').map((item) => item.trim()).filter(Boolean),
          sampleTestCases: [{ input: form.sampleInput, expectedOutput: form.sampleOutput }],
          evaluationTestCases: [{ input: form.evaluationInput, expectedOutput: form.evaluationOutput }]
        }
      });
      navigate('/rooms/create');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="form-card wide-form-card">
      <p className="eyebrow">Interviewer tools</p>
      <h1>Create an interview problem</h1>
      <form onSubmit={submit} className="form-stack">
        <label>Title<input required value={form.title} onChange={(event) => update('title', event.target.value)} /></label>
        <label>Description<textarea required rows="6" value={form.description} onChange={(event) => update('description', event.target.value)} /></label>
        <label>Difficulty<select value={form.difficulty} onChange={(event) => update('difficulty', event.target.value)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
        <fieldset><legend>Supported languages</legend><label className="checkbox-label"><input type="checkbox" checked={form.supportedLanguages.includes('javascript')} onChange={() => toggleLanguage('javascript')} /> JavaScript</label><label className="checkbox-label"><input type="checkbox" checked={form.supportedLanguages.includes('cpp')} onChange={() => toggleLanguage('cpp')} /> C++</label></fieldset>
        <label>Constraints <span className="field-hint">one per line</span><textarea rows="3" value={form.constraints} onChange={(event) => update('constraints', event.target.value)} /></label>
        <div className="test-case-grid"><div><h2>Visible sample case</h2><label>Input<textarea required rows="3" value={form.sampleInput} onChange={(event) => update('sampleInput', event.target.value)} /></label><label>Expected output<textarea required rows="3" value={form.sampleOutput} onChange={(event) => update('sampleOutput', event.target.value)} /></label></div><div><h2>Private evaluation case</h2><label>Input<textarea required rows="3" value={form.evaluationInput} onChange={(event) => update('evaluationInput', event.target.value)} /></label><label>Expected output<textarea required rows="3" value={form.evaluationOutput} onChange={(event) => update('evaluationOutput', event.target.value)} /></label></div></div>
        <ErrorMessage message={error} />
        <button className="button button-primary" disabled={submitting || form.supportedLanguages.length === 0} type="submit">{submitting ? 'Saving…' : 'Save problem'}</button>
      </form>
    </section>
  );
}

function RoomPage() {
  const { roomCode } = useParams();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadRoom() {
      try {
        let result;
        try {
          result = await apiRequest(`/api/v1/rooms/${roomCode}`);
        } catch (requestError) {
          if (!inviteToken || requestError.status !== 403) {
            throw requestError;
          }
          result = await apiRequest('/api/v1/rooms/join', {
            method: 'POST',
            body: { roomCode, inviteToken }
          });
        }
        if (active) {
          setRoom(result.room);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadRoom();
    return () => { active = false; };
  }, [inviteToken, roomCode]);

  if (loading) return <LoadingCard label="Opening interview room…" />;
  if (error) return <section className="panel-card"><ErrorMessage message={error} /><Link className="button button-secondary" to="/dashboard">Back to dashboard</Link></section>;
  if (!room) return null;
  return <InterviewWorkspace room={room} />;
}

function InterviewWorkspace({ room }) {
  const { token, user } = useAuth();
  const [problem, setProblem] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [presence, setPresence] = useState({});
  const [connection, setConnection] = useState('connecting');
  const [language, setLanguage] = useState('javascript');
  const [source, setSource] = useState('');
  const [execution, setExecution] = useState(null);
  const [executionError, setExecutionError] = useState('');
  const [executing, setExecuting] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const handlePresence = useCallback((update) => {
    setPresence((current) => ({ ...current, [update.userId]: update }));
  }, []);

  useEffect(() => {
    apiRequest(`/api/v1/rooms/${room.roomCode}/problem`)
      .then((response) => {
        setProblem(response.problem);
        setLanguage((current) => response.problem.supportedLanguages.includes(current) ? current : response.problem.supportedLanguages[0]);
      })
      .catch(() => setProblem(null));
    if (user.role === 'interviewer') {
      apiRequest(`/api/v1/rooms/${room.roomCode}/notes`)
        .then((response) => setNotes(response.notes))
        .catch(() => setNotes(''));
    }
  }, [room.roomCode, user.role]);

  useEffect(() => {
    if (!room.startedAt || room.status !== 'active') return undefined;
    const updateTimer = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - new Date(room.startedAt).getTime()) / 1000)));
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [room.startedAt, room.status]);

  const handleCodeChange = useCallback((value) => setSource(value), []);

  async function runExecution(mode) {
    if (!problem || !source.trim()) return;
    setExecuting(true);
    setExecutionError('');
    try {
      const response = await apiRequest(`/api/v1/rooms/${room.roomCode}/execute`, {
        method: 'POST',
        body: { language, source, mode }
      });
      setExecution(response.execution);
    } catch (requestError) {
      setExecutionError(requestError.message);
    } finally {
      setExecuting(false);
    }
  }

  async function saveNotes() {
    try {
      await apiRequest(`/api/v1/rooms/${room.roomCode}/notes`, { method: 'PUT', body: { content: notes } });
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 1800);
    } catch (requestError) {
      setExecutionError(requestError.message);
    }
  }

  const timerText = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`;

  return (
    <section className="workspace-page">
      <div className="workspace-header">
        <div><p className="eyebrow">Room {room.roomCode}</p><h1>Interview workspace</h1></div>
        <div className="workspace-meta"><span className={`connection-dot connection-${connection}`} />{connection}<span className="timer">{room.status === 'active' ? timerText : 'Waiting'}</span></div>
      </div>
      <div className="workspace-grid">
        <aside className="problem-panel panel-surface">
          <p className="eyebrow">Problem statement</p>
          {problem ? <><h2>{problem.title}</h2><span className="status-pill status-active">{problem.difficulty}</span><p>{problem.description}</p>{problem.constraints.length ? <><h3>Constraints</h3><ul>{problem.constraints.map((constraint) => <li key={constraint}>{constraint}</li>)}</ul></> : null}<h3>Example</h3>{problem.sampleTestCases.map((testCase, index) => <pre className="example-block" key={`${testCase.input}-${index}`}>Input: {testCase.input}{'\n'}Output: {testCase.expectedOutput}</pre>)}</> : <><h2>No problem assigned</h2><p>This room can still be used for collaborative editing.</p></>}
        </aside>
        <section className="editor-panel panel-surface">
          <div className="editor-toolbar">
            <label>Language<select value={language} onChange={(event) => setLanguage(event.target.value)}>{(problem?.supportedLanguages || ['javascript', 'cpp']).map((item) => <option key={item} value={item}>{item === 'cpp' ? 'C++' : 'JavaScript'}</option>)}</select></label>
            <div className="editor-actions"><button className="button button-secondary small-button" disabled={executing || !problem} onClick={() => runExecution('run')} type="button">{executing ? 'Running…' : 'Run'}</button><button className="button button-primary small-button" disabled={executing || !problem} onClick={() => runExecution('submit')} type="button">Submit</button><span className="editor-user">{user.name}</span></div>
          </div>
          <div className="editor-frame">
            <CollaborativeEditor
              roomCode={room.roomCode}
              token={token}
              language={language}
              onCodeChange={handleCodeChange}
              onConnectionChange={setConnection}
              onParticipantsChange={setParticipants}
              onPresence={handlePresence}
            />
          </div>
          <div className="output-panel"><span>Execution output</span>{executionError ? <ErrorMessage message={executionError} /> : null}{execution ? <><strong className="execution-status">{execution.status}{execution.passed === true ? ' · all tests passed' : ''}</strong>{execution.testResults?.map((testCase) => <div className="test-result" key={testCase.id}><span>{testCase.id}</span><strong>{testCase.status}</strong><pre>{testCase.actualOutput || testCase.stderr || ''}</pre></div>)}</> : <p>Run sample cases or submit against the private evaluation cases.</p>}</div>
        </section>
        <aside className="participants-panel panel-surface">
          <p className="eyebrow">Participants</p>
          <div className="participant-list">
            {participants.map((participant) => (
              <div className="participant-row" key={participant.connectionId || participant.userId}>
                <span className="avatar">{participant.name?.slice(0, 1).toUpperCase()}</span>
                <div><strong>{participant.name}</strong><small>{participant.role}{presence[participant.userId]?.activity === 'editing' ? ' · editing' : ''}{presence[participant.userId]?.cursor ? ` · line ${presence[participant.userId].cursor.line}` : ''}</small></div>
              </div>
            ))}
          </div>
          <div className="session-info"><span>Status</span><strong>{room.status}</strong></div>
          {user.role === 'interviewer' ? <div className="notes-section"><label>Private notes<textarea rows="8" value={notes} onChange={(event) => setNotes(event.target.value)} /></label><button className="button button-secondary small-button" type="button" onClick={saveNotes}>{notesSaved ? 'Saved' : 'Save notes'}</button></div> : null}
        </aside>
      </div>
    </section>
  );
}

function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/problems/create" element={<ProtectedRoute><CreateProblemPage /></ProtectedRoute>} />
        <Route path="/rooms/create" element={<ProtectedRoute><CreateRoomPage /></ProtectedRoute>} />
        <Route path="/rooms/:roomCode" element={<ProtectedRoute><RoomPage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default App;
