import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';

const nav = [
  ['dashboard','Overview','◫'], ['practice','Mock interview','◉'], ['resume','Résumé review','▤'],
  ['builder','Résumé builder','✎'], ['roadmap','Learning roadmap','↵'], ['history','Interview history','◷']
];

async function request(path, body, method = body === undefined ? 'GET' : 'POST') {
  const binary = body instanceof File;
  const response = await fetch('/api'+path,{
    method,
    headers:body === undefined ? {} : {'Content-Type':binary ? 'application/pdf' : 'application/json'},
    body:body === undefined ? undefined : binary ? body : JSON.stringify(body)
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

const blankResume = {name:'',contact:'',summary:'',experience:'',skills:'',education:''};
const resumeFields = [['name','Full name'],['contact','Email, phone or portfolio'],['summary','Professional summary'],['experience','Experience and projects'],['skills','Skills'],['education','Education']];
const date = value => new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric'}).format(new Date(value));

function App() {
  const [user,setUser] = useState(null);
  const [loading,setLoading] = useState(true);
  const [config,setConfig] = useState({});
  const [view,setView] = useState('dashboard');
  const [records,setRecords] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [register,setRegister] = useState(false);
  const [role,setRole] = useState('');
  const [level,setLevel] = useState('Intermediate');
  const [type,setType] = useState('Technical');
  const [focus,setFocus] = useState('');
  const [plan,setPlan] = useState(null);
  const [interview,setInterview] = useState(null);
  const [answers,setAnswers] = useState([]);
  const [step,setStep] = useState(0);
  const [text,setText] = useState('');
  const [review,setReview] = useState(null);
  const [resume,setResume] = useState(blankResume);
  const speech = useRef(null);

  useEffect(()=>{
    request('/config').then(setConfig).catch(()=>setError('The platform is unavailable. Refresh to retry.'));
    request('/me').then(setUser).catch(()=>{}).finally(()=>setLoading(false));
  },[]);
  useEffect(()=>{
    if (user) request('/interviews').then(setRecords).catch(error=>setError(error.message));
  },[user]);

  async function run(action) {
    setError('');
    setBusy(true);
    try { await action(); } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  function navigate(next) {
    window.speechSynthesis?.cancel();
    speech.current?.abort();
    setError('');
    setView(next);
    window.scrollTo(0,0);
  }
  function openInterview(record) {
    setInterview(record);
    setAnswers(record.answers || record.questions.map(()=>'')); 
    setStep(record.step || 0);
    navigate(record.status === 'Completed' ? 'report' : 'session');
  }
  function remember(record) {
    setRecords(all=>[record,...all.filter(item=>item._id !== record._id)].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
  }
  function saveDraft(nextStep, exit = false) {
    speech.current?.abort();
    window.speechSynthesis?.cancel();
    return run(async()=>{
      const record = await request(`/interviews/${interview._id}/draft`,{answers,step:nextStep});
      remember(record);
      setStep(nextStep);
      if (exit) navigate('history');
    });
  }
  const credits = Math.max(0,150-records.filter(record=>record.creditSlot).length*50);
  const done = records.filter(record=>record.status === 'Completed');
  const average = done.length ? Math.round(done.reduce((sum,item)=>sum+item.report.score,0)/done.length) : null;
  const navView = view === 'session' ? 'practice' : view === 'report' ? 'history' : view;

  if (loading) return <div className="loading">Opening Interview Desk…</div>;
  if (!user) return <main className="signin">
    <section className="signin-intro"><Brand/><h1>Practice for the<br/>real interview.</h1><p>Rehearse answers, review your résumé, and build a plan for your next interview.</p></section>
    <section className="signin-body"><form className="auth-form" onSubmit={event=>{
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      run(async()=>{setUser(await request('/auth/'+(register?'register':'login'),fields)); navigate('dashboard');});
    }}>
      <h2>{register ? 'Create your account' : 'Sign in'}</h2>
      {error && <ErrorBox message={error}/>}
      {register && <label>Name<input name="name" autoComplete="name" required maxLength="80"/></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength="254"/></label>
      <label>Password<input name="password" type="password" autoComplete={register?'new-password':'current-password'} minLength="8" maxLength="128" required/></label>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      <button className="link" type="button" disabled={busy} onClick={()=>{setRegister(!register);setError('');}}>{register?'Already have an account? Sign in':'Create an account'}</button>
      {config.firebase && <button className="secondary" type="button" disabled={busy} onClick={()=>run(async()=>{
        const {getApps,initializeApp}=await import('@firebase/app');
        const {getAuth,inMemoryPersistence,setPersistence,GoogleAuthProvider,signInWithPopup,signOut}=await import('@firebase/auth');
        const auth=getAuth(getApps()[0] || initializeApp(config.firebase));
        await setPersistence(auth,inMemoryPersistence);
        const result=await signInWithPopup(auth,new GoogleAuthProvider());
        try {setUser(await request('/auth/google',{token:await result.user.getIdToken()}));}
        finally {await signOut(auth);}
        navigate('dashboard');
      })}>Continue with Google</button>}
      {config.guestEnabled && <button className="secondary" type="button" disabled={busy} onClick={()=>run(async()=>{setUser(await request('/auth/guest',{}));navigate('dashboard');})}>Continue as guest</button>}
    </form></section>
  </main>;

  return <div className="shell">
    <aside className="sidebar">
      <Brand/>
      <nav aria-label="Workspace">{nav.map(([id,label,icon])=><button key={id} className={navView===id?'selected':''} aria-current={navView===id?'page':undefined} disabled={busy} onClick={()=>navigate(id)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
      <div className="account"><span className="avatar" aria-hidden="true">{user.name.slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><button className="link" disabled={busy} onClick={()=>run(async()=>{
        await request('/auth/logout',{},'POST');
        setUser(null);setRecords([]);setInterview(null);setResume(blankResume);setText('');setReview(null);setRole('');setAnswers([]);setFocus('');setPlan(null);navigate('dashboard');
      })}>Sign out</button></div></div>
    </aside>
    <main className="workspace">
      <header className="topbar"><span>Workspace <b aria-hidden="true">/</b> {nav.find(([id])=>id===navView)?.[1]}</span>{config.mode && <span className="mode"><i/>{config.mode==='ai'?'AI connected':'Demo mode'}</span>}</header>
      <div className="content">
        {error && <ErrorBox message={error}/>}
        {view==='dashboard' && <>
          <div className="hero"><div><h1>Get ready for your<br/>next interview.</h1><p>Practice with role-specific questions and review where you can improve.</p><button className="primary" onClick={()=>navigate('practice')}>Start a mock interview <span aria-hidden="true">→</span></button></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit orbit-c"/><div className="core"><span>→</span></div></div></div>
          <div className="stats"><Stat label="Practice credits" value={credits}/><Stat label="Completed" value={done.length}/><Stat label="Average score" value={average===null?'—':average+'%'}/></div>
          <div className="heading"><h2>Preparation tools</h2></div>
          <div className="tools">
            <Tool title="Mock interview" icon="◉" description="Choose a role and answer four practice questions." onClick={()=>navigate('practice')}/>
            <Tool title="Résumé review" icon="▤" description="Check your résumé against the role you want." onClick={()=>navigate('resume')}/>
            <Tool title="Résumé builder" icon="✎" description="Create a clean, printable résumé." onClick={()=>navigate('builder')}/>
          </div>
          <div className="heading"><h2>Recent activity</h2>{records.length>0 && <button className="link" onClick={()=>navigate('history')}>View history →</button>}</div>
          <History records={records.slice(0,3)} open={openInterview}/>
        </>}
        {view==='practice' && <>
          <PageTitle title="Mock interview" text="Choose a role, interview type, and difficulty. You’ll answer four questions and receive a report and practice plan."/>
          <form className="panel form" onSubmit={event=>{
            event.preventDefault();
            run(async()=>{const record=await request('/interviews',{role,level,type});remember(record);openInterview(record);});
          }}>
            <label>Target role<input value={role} onChange={event=>setRole(event.target.value)} placeholder="e.g. Frontend Developer" required maxLength="100"/></label>
            <label>Interview type<select value={type} onChange={event=>setType(event.target.value)}>{['Technical','Behavioral','Coding'].map(item=><option key={item}>{item}</option>)}</select></label>
            <label>Difficulty<select value={level} onChange={event=>setLevel(event.target.value)}>{['Beginner','Intermediate','Advanced'].map(item=><option key={item}>{item}</option>)}</select></label>
            <p>{credits} credits available. Each new interview uses 50 credits.</p>
            <button className="primary" disabled={busy || credits<50}>{busy?'Preparing questions…':'Start interview →'}</button>
          </form>
        </>}
        {view==='session' && interview && <>
          <PageTitle title={interview.role} text={`${interview.level} · ${interview.type || 'Technical'}`}/>
          <form className="panel form" onSubmit={event=>{
            event.preventDefault();
            if (!answers[step].trim()) return setError('Enter an answer before continuing.');
            if (step<answers.length-1) return saveDraft(step+1);
            run(async()=>{const record=await request(`/interviews/${interview._id}/complete`,{answers});remember(record);openInterview(record);});
          }}>
            <div className="question-meta"><strong>Question {step+1} of {answers.length}</strong><progress value={step+1} max={answers.length}/></div>
            <h2>{interview.questions[step]}</h2>
            {window.speechSynthesis && <button className="link" type="button" onClick={()=>{window.speechSynthesis.cancel();window.speechSynthesis.speak(new SpeechSynthesisUtterance(interview.questions[step]));}}>Read question aloud</button>}
            <label>Your answer<textarea required rows="7" value={answers[step]} maxLength="4000" onChange={event=>setAnswers(values=>values.map((value,index)=>index===step?event.target.value:value))}/></label>
            <div className="actions">
              {step>0 && <button className="secondary" type="button" disabled={busy} onClick={()=>saveDraft(step-1)}>Back</button>}
              <button className="primary" disabled={busy}>{busy?'Please wait…':step===answers.length-1?'Finish interview':'Next question →'}</button>
              <button className="link" type="button" disabled={busy} onClick={()=>saveDraft(step,true)}>Save and exit</button>
              {(window.SpeechRecognition || window.webkitSpeechRecognition) && <button className="secondary" type="button" disabled={busy} onClick={()=>{
                speech.current?.abort();
                const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
                const recognition = new Recognition();
                speech.current = recognition;
                recognition.lang='en-US';
                recognition.onresult=event=>setAnswers(values=>values.map((value,index)=>index===step?`${value} ${event.results[0][0].transcript}`.trim().slice(0,4000):value));
                recognition.onerror=event=>{if(event.error!=='aborted')setError('Microphone input is unavailable. You can type your answer.');};
                recognition.start();
              }}>Dictate answer</button>}
            </div>
          </form>
        </>}
        {view==='report' && interview?.report && <>
          <PageTitle title="Interview report" text={`${interview.role} · ${date(interview.completedAt)}`}/>
          <Assessment result={interview.report}/>
          <section className="panel"><h2>Question-by-question feedback</h2>{interview.questions.map((question,index)=><div className="feedback" key={index}><h3>{index+1}. {question}</h3><p className="response">{interview.answers[index]}</p><p>{interview.report.feedback[index]}</p></div>)}</section>
          <Roadmap plan={interview.roadmap}/>
        </>}
        {view==='resume' && <>
          <PageTitle title="Résumé review" text="Get a score, strengths, and concrete changes for your target role."/>
          <form className="panel form" onSubmit={event=>{event.preventDefault();run(async()=>setReview(await request('/resume/score',{role,text})));}}>
            <label>Target role<input value={role} onChange={event=>{setRole(event.target.value);setReview(null);}} placeholder="e.g. Data Analyst" required maxLength="100"/></label>
            <label>Upload a résumé PDF <small>(up to 4 MB)</small><input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event=>{
              const file=event.target.files[0];
              if (file) run(async()=>{const result=await request('/resume/pdf',file);setText(result.text);setReview(null);});
            }}/></label>
            <label>Résumé text<textarea rows="8" value={text} minLength="40" maxLength="16000" required onChange={event=>{setText(event.target.value);setReview(null);}} placeholder="Paste your résumé or upload a PDF above."/></label>
            <button className="primary" disabled={busy}>{busy?'Working…':'Review résumé →'}</button>
          </form>
          {review && <Assessment result={review}/>}
        </>}
        {view==='builder' && <>
          <PageTitle title="Résumé builder" text="Enter your details, then print or save your résumé as a PDF."/>
          <div className="builder-grid">
            <form className="panel form" onSubmit={event=>{event.preventDefault();window.print();}}>
              {resumeFields.map(([key,label],index)=><label key={key}>{label}{index<2
                ? <input value={resume[key]} required onChange={event=>setResume({...resume,[key]:event.target.value})}/>
                : <textarea rows="3" value={resume[key]} onChange={event=>setResume({...resume,[key]:event.target.value})}/>}</label>)}
              <button className="primary">Print or save PDF →</button>
              <button className="secondary" type="button" disabled={!resume.name} onClick={()=>{setText(resumeFields.map(([key,label])=>`${label}\n${resume[key]}`).join('\n\n'));setReview(null);navigate('resume');}}>Open in résumé review</button>
            </form>
            <article className="paper"><h2>{resume.name || 'Your name'}</h2><p>{resume.contact || 'Contact details'}</p>{resumeFields.slice(2).map(([key,label])=>resume[key] && <section key={key}><h3>{label}</h3><p>{resume[key]}</p></section>)}</article>
          </div>
        </>}
        {view==='roadmap' && <>
          <PageTitle title="Learning roadmap" text="Build a four-week practice plan for a target role."/>
          <form className="panel form" onSubmit={event=>{event.preventDefault();run(async()=>setPlan(await request('/roadmap',{role,focus})));}}>
            <label>Target role<input required value={role} maxLength="100" onChange={event=>{setRole(event.target.value);setPlan(null);}}/></label>
            <label>What would you like to improve? <small>(optional)</small><textarea rows="3" value={focus} maxLength="500" onChange={event=>{setFocus(event.target.value);setPlan(null);}}/></label>
            <button className="primary" disabled={busy}>{busy?'Building your plan…':'Generate roadmap →'}</button>
          </form>
          {plan && <Roadmap plan={plan}/>}
        </>}
        {view==='history' && <><PageTitle title="Interview history" text="Resume a session or revisit a completed report."/><History records={records} open={openInterview}/></>}
      </div>
      <footer>Interview Desk{config.persistent===false && ' · Local demo data resets when the server restarts'}</footer>
    </main>
  </div>;
}
function Brand(){return <div className="brand"><span aria-hidden="true"><i>→</i></span>Interview Desk</div>;}
function ErrorBox({message}){return <p className="error" role="alert">{message}</p>;}
function PageTitle({title,text}){return <div className="page-title"><h1>{title}</h1><p>{text}</p></div>;}
function Stat({label,value}){return <div className="stat"><span>{label}</span><strong>{value}</strong></div>;}
function Tool({title,icon,description,onClick}){return <button className="tool" onClick={onClick}><span className="tool-icon" aria-hidden="true">{icon}</span><strong>{title}</strong><span>{description}</span><b aria-hidden="true">→</b></button>;}
function Items({items}){return <ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul>;}
function Assessment({result}){return <section className="panel assessment"><div><span>Overall score</span><strong>{result.score}<small>/100</small></strong></div><div><h3>Strengths</h3><Items items={result.strengths}/></div><div><h3>What to improve</h3><Items items={result.improvements}/></div></section>;}
function Roadmap({plan}){
  return <section className="panel"><h2>Four-week learning roadmap</h2><div className="weeks">{plan.weeks.map((week,index)=><div key={index}><strong className="eyebrow">Week {index+1}</strong><h3>{week.title}</h3><Items items={week.tasks}/></div>)}</div></section>;
}
function History({records,open}){
  if (!records.length) return <div className="panel empty"><strong>No interviews yet</strong><p>Your sessions and reports will appear here.</p></div>;
  return <div className="panel history">{records.map(record=><button key={record._id} onClick={()=>open(record)}><div><strong>{record.role}</strong><span>{record.level} · {date(record.createdAt)}</span></div><span className="status">{record.status}{record.report ? ` · ${record.report.score}%` : ''}</span><b aria-hidden="true">→</b></button>)}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);
