import { useState, useEffect, useCallback } from "react";

// ── Pontuação ─────────────────────────────────────────────────────────────────
const PTS = { enrollment: 100, presence: 30, visitor: 50, visitor_ne: 80, participation: 5 };

// ── API Supabase (fetch, sem SDK) ─────────────────────────────────────────────
const SUPABASE_URL = "https://xvdcmobndenivkequsen.supabase.co"; // ← cole sua URL aqui
const SUPABASE_KEY = "sb_publishable_gkCogk-MyZYcna6rJLnLqA_XCGgVxFX";               // ← cole sua anon key aqui

const api = { url: SUPABASE_URL, key: SUPABASE_KEY, token: "" };

const h = (extra = {}) => ({
  "Content-Type": "application/json",
  apikey: api.key,
  Authorization: `Bearer ${api.token || api.key}`,
  Prefer: "return=representation",
  ...extra,
});

const get  = async (t, q="") => { try { const r=await fetch(`${api.url}/rest/v1/${t}?${q}`,{headers:h()}); return r.ok?r.json():[] } catch{return[]} };
const post = async (t, b)    => { try { const r=await fetch(`${api.url}/rest/v1/${t}`,{method:"POST",headers:h(),body:JSON.stringify(b)}); return r.ok?r.json():null } catch{return null} };
const patch= async (t, b, q) => { try { const r=await fetch(`${api.url}/rest/v1/${t}?${q}`,{method:"PATCH",headers:h(),body:JSON.stringify(b)}); return r.ok?r.json():null } catch{return null} };
const del  = async (t, q)    => { try { await fetch(`${api.url}/rest/v1/${t}?${q}`,{method:"DELETE",headers:h()}) } catch{} };
const ups  = async (t, b)    => { try { const r=await fetch(`${api.url}/rest/v1/${t}`,{method:"POST",headers:h({Prefer:"resolution=merge-duplicates,return=representation"}),body:JSON.stringify(b)}); return r.ok?r.json():null } catch{return null} };
const signUp = async (e,p) => { try { const r=await fetch(`${api.url}/auth/v1/signup`,{method:"POST",headers:{"Content-Type":"application/json",apikey:api.key},body:JSON.stringify({email:e,password:p})}); return r.json() } catch(err){return{error:{message:err.message}}} };
const signIn = async (e,p) => { try { const r=await fetch(`${api.url}/auth/v1/token?grant_type=password`,{method:"POST",headers:{"Content-Type":"application/json",apikey:api.key},body:JSON.stringify({email:e,password:p})}); return r.json() } catch(err){return{error:{message:err.message}}} };

// ── Router ────────────────────────────────────────────────────────────────────
function useHash() {
  const [hash, set] = useState(window.location.hash || "#/");
  useEffect(() => {
    const h = () => set(window.location.hash || "#/");
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return [hash, p => { window.location.hash = p; }];
}

// ── SQL do banco ──────────────────────────────────────────────────────────────
const SQL = `-- Execute no SQL Editor do Supabase:

create table classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  public_token text unique default gen_random_uuid()::text not null,
  created_at timestamptz default now()
);
create table students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references classes(id) on delete cascade not null,
  name text not null,
  enrolled boolean default true,
  created_at timestamptz default now()
);
create table sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references classes(id) on delete cascade not null,
  title text not null,
  date date not null,
  created_at timestamptz default now()
);
create table session_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references sessions(id) on delete cascade not null,
  student_id uuid references students(id) on delete cascade not null,
  present boolean default false,
  visitors int default 0,
  participations int default 0,
  unique(session_id, student_id)
);

alter table classes enable row level security;
alter table students enable row level security;
alter table sessions enable row level security;
alter table session_records enable row level security;

create policy "cls_sel" on classes for select using (true);
create policy "cls_ins" on classes for insert with check (teacher_id = auth.uid());
create policy "cls_upd" on classes for update using (teacher_id = auth.uid());
create policy "cls_del" on classes for delete using (teacher_id = auth.uid());

create policy "std_sel" on students for select using (true);
create policy "std_ins" on students for insert with check (class_id in (select id from classes where teacher_id = auth.uid()));
create policy "std_upd" on students for update using (class_id in (select id from classes where teacher_id = auth.uid()));
create policy "std_del" on students for delete using (class_id in (select id from classes where teacher_id = auth.uid()));

create policy "ses_sel" on sessions for select using (true);
create policy "ses_ins" on sessions for insert with check (class_id in (select id from classes where teacher_id = auth.uid()));
create policy "ses_del" on sessions for delete using (class_id in (select id from classes where teacher_id = auth.uid()));

create policy "rec_sel" on session_records for select using (true);
create policy "rec_ins" on session_records for insert with check (session_id in (select s.id from sessions s join classes c on c.id=s.class_id where c.teacher_id=auth.uid()));
create policy "rec_upd" on session_records for update using (session_id in (select s.id from sessions s join classes c on c.id=s.class_id where c.teacher_id=auth.uid()));`;

// ══════════════════════════════════════════════════════════════════════════════
// APP ROOT
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [ready, setReady] = useState(!!(SUPABASE_URL && SUPABASE_KEY && !SUPABASE_URL.includes("SEU_PROJETO")));
  const [user,  setUser]  = useState(null);
  const [hash,  nav]      = useHash();

  const rankM = hash.match(/^#\/ranking\/([^?#]+)/);
  const sessM = hash.match(/^#\/class\/([^/]+)\/session\/([^?#]+)/);
  const clsM  = hash.match(/^#\/class\/([^/?#]+)/);

  const configure = (url, key) => { api.url = url.replace(/\/$/, ""); api.key = key; setReady(true); };

  if (rankM) {
    const qs = hash.includes("?") ? hash.split("?")[1] : "";
    const p  = new URLSearchParams(qs);
    if (p.get("url") && p.get("key")) { api.url = p.get("url"); api.key = p.get("key"); }
    return <PublicRanking token={rankM[1]} />;
  }
  if (!ready) return <ConfigScreen onConfigure={configure} />;
  if (!user)  return <AuthScreen onLogin={(u,t) => { api.token=t; setUser(u); }} />;
  if (sessM)  return <SessionDetail classId={sessM[1]} sessionId={sessM[2]} nav={nav} />;
  if (clsM)   return <ClassDetail  classId={clsM[1]}  nav={nav} userId={user.id} />;
  return <ClassList nav={nav} userId={user.id} onLogout={() => { api.token=""; setUser(null); nav("#/"); }} />;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONFIG SCREEN
// ══════════════════════════════════════════════════════════════════════════════
function ConfigScreen({ onConfigure }) {
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [showSQL, setShowSQL] = useState(false);
  return (
    <div style={S.center}>
      <div style={{...S.card, maxWidth:400, width:"100%"}}>
        <div style={{textAlign:"center",marginBottom:20}}>
          <div style={{fontSize:52}}>🏆</div>
          <h2 style={{margin:"4px 0"}}>EBD Ranking</h2>
          <p style={{margin:0,color:"#666",fontSize:13}}>Configure a conexão com o Supabase</p>
        </div>
        <label style={S.lbl}>Supabase URL</label>
        <input style={S.inp} placeholder="https://xxxx.supabase.co" value={url} onChange={e=>setUrl(e.target.value)} />
        <label style={S.lbl}>Anon Key</label>
        <input style={S.inp} placeholder="eyJhbGci..." value={key} onChange={e=>setKey(e.target.value)} />
        <button style={{...S.btn,width:"100%",marginTop:4}} disabled={!url||!key} onClick={()=>onConfigure(url,key)}>Acessar App</button>
        <button style={{...S.ghost,width:"100%",marginTop:8,fontSize:12}} onClick={()=>setShowSQL(v=>!v)}>
          {showSQL?"▲ Ocultar SQL do banco":"▼ Ver SQL para configurar o banco"}
        </button>
        {showSQL && <pre style={{background:"#1e1e1e",color:"#d4d4d4",padding:12,borderRadius:8,fontSize:10,overflow:"auto",marginTop:8,maxHeight:260,lineHeight:1.55}}>{SQL}</pre>}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTH SCREEN
// ══════════════════════════════════════════════════════════════════════════════
function AuthScreen({ onLogin }) {
  const [mode,  setMode]  = useState("login");
  const [email, setEmail] = useState("");
  const [pw,    setPw]    = useState("");
  const [err,   setErr]   = useState("");
  const [busy,  setBusy]  = useState(false);

  const MSGS = {
    "Invalid login credentials":    "E-mail ou senha incorretos.",
    "Email not confirmed":          "Confirme seu e-mail antes de entrar.\n→ No Supabase: Authentication → Providers → Email → desative 'Confirm email'.",
    "User already registered":      "Este e-mail já está cadastrado. Tente entrar.",
    "Password should be at least":  "A senha deve ter pelo menos 6 caracteres.",
    "Unable to validate email":     "E-mail inválido.",
    "signup_disabled":              "Cadastro desabilitado. Verifique as configurações do Supabase.",
  };
  const friendlyErr = (msg="") => {
    for (const [k,v] of Object.entries(MSGS)) if (msg.includes(k)) return v;
    return msg || "Erro desconhecido. Verifique a URL e a chave do Supabase.";
  };

  const submit = async () => {
    if (pw.length < 6) { setErr("A senha deve ter pelo menos 6 caracteres."); return; }
    setErr(""); setBusy(true);
    try {
      if (mode === "signup") {
        const r = await signUp(email, pw);
        // Mostra a resposta bruta para diagnóstico
        const raw = JSON.stringify(r, null, 2);

        if (r.error) {
          setErr(`❌ Supabase rejeitou o cadastro:\n"${r.error.message}"\n\nResposta completa:\n${raw}`);
          return;
        }

        // Cadastro criado — verifica se precisa confirmar e-mail
        // Supabase retorna o usuário direto no objeto raiz (r.id) ou em r.user
        const usr = r.id ? r : r.user;

        if (usr?.id) {
          // Conta criada — tenta login imediato
          const r2 = await signIn(email, pw);
          if (r2.access_token) { onLogin(r2.user, r2.access_token); return; }
          if (r2.error?.message?.includes("Email not confirmed") || r2.error?.message?.includes("not confirmed")) {
            setErr('⚠️ Conta criada!\n\nMas o Supabase exige confirmação de e-mail. Para corrigir:\n\n1. Supabase → Authentication → Providers\n2. Clique em Email\n3. Desative Confirm email\n4. Salve e tente entrar novamente.');
            return;
          }
          setErr(`Conta criada mas login falhou:\n${r2.error?.message || JSON.stringify(r2)}`);
          return;
        }

        setErr(`⚠️ Resposta inesperada:\n${raw}`);
      } else {
        const r = await signIn(email, pw);
        if (r.error) { setErr(`❌ ${friendlyErr(r.error.message)}\n\nDetalhe: ${r.error.message}`); return; }
        if (!r.access_token) { setErr(`Resposta inválida:\n${JSON.stringify(r,null,2)}`); return; }
        onLogin(r.user, r.access_token);
      }
    } catch(e) {
      setErr("Não foi possível conectar ao Supabase. Verifique a URL e a chave.");
    } finally { setBusy(false); }
  };

  return (
    <div style={S.center}>
      <div style={{...S.card,maxWidth:380,width:"100%"}}>
        <div style={{textAlign:"center",marginBottom:20}}>
          <div style={{fontSize:52}}>🏆</div>
          <h2 style={{margin:"4px 0"}}>EBD Ranking</h2>
          <p style={{margin:0,color:"#666",fontSize:13}}>{mode==="login"?"Acesso do professor":"Criar conta de professor"}</p>
        </div>
        <label style={S.lbl}>E-mail</label>
        <input style={S.inp} type="email" placeholder="professor@email.com" value={email} onChange={e=>setEmail(e.target.value)} />
        <label style={S.lbl}>Senha</label>
        <input style={S.inp} type="password" placeholder="••••••••" value={pw} onChange={e=>setPw(e.target.value)} onKeyDown={e=>e.key==="Enter"&&submit()} />
        {err && <p style={{color:"#dc2626",fontSize:12,margin:"4px 0 8px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:8,padding:"8px 10px",whiteSpace:"pre-line",lineHeight:1.5}}>{err}</p>}
        <button style={{...S.btn,width:"100%",marginTop:4}} disabled={busy||!email||!pw} onClick={submit}>
          {busy?"Aguarde...":mode==="login"?"Entrar":"Criar conta"}
        </button>
        <button style={{...S.ghost,width:"100%",marginTop:8}} onClick={()=>{setMode(m=>m==="login"?"signup":"login");setErr("");}}>
          {mode==="login"?"Não tenho conta — Cadastrar":"Já tenho conta — Entrar"}
        </button>

        <div style={{borderTop:"1px solid #f0f0f0",marginTop:16,paddingTop:12}}>
          <button style={{...S.ghost,width:"100%",fontSize:12,color:"#888"}} onClick={async()=>{
            setErr("Testando conexão...");
            try {
              const r = await fetch(`${api.url}/auth/v1/settings`,{headers:{"apikey":api.key}});
              const txt = await r.text();
              setErr(`✅ Supabase OK (status ${r.status})\n\nSe o login ainda falhar, desative "Confirm email" em:\nAuthentication → Providers → Email`);
            } catch(e) {
              setErr(`❌ Falha na conexão:\n${e.message}\n\n⚠️ O preview aqui no Claude.ai pode bloquear chamadas externas. Faça o deploy no Vercel e teste de lá.`);
            }
          }}>🔌 Testar conexão com Supabase</button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASS LIST
// ══════════════════════════════════════════════════════════════════════════════
function ClassList({ nav, userId, onLogout }) {
  const [classes, setClasses] = useState([]);
  const [name,    setName]    = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await get("classes", `select=*&teacher_id=eq.${userId}&order=created_at.desc`);
    setClasses(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (!name.trim()) return;
    await post("classes", { teacher_id: userId, name: name.trim() });
    setName(""); load();
  };

  return (
    <div style={S.page}>
      <div style={S.bar}>
        <h2 style={{margin:0,fontSize:20}}>🏆 Minhas Turmas</h2>
        <button style={S.ghost} onClick={onLogout}>Sair</button>
      </div>
      <div style={{display:"flex",gap:8,marginBottom:16}}>
        <input style={{...S.inp,flex:1,margin:0}} placeholder="Nome da turma (ex: Adultos 2025)" value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&create()} />
        <button style={S.btn} onClick={create}>Criar</button>
      </div>
      {loading ? <p style={{color:"#999"}}>Carregando...</p>
        : classes.length===0 ? <div style={{textAlign:"center",padding:40,color:"#aaa"}}><p style={{fontSize:40}}>📚</p><p>Nenhuma turma criada ainda.</p></div>
        : classes.map(c => (
          <div key={c.id} style={{...S.card,display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 16px",marginBottom:8,cursor:"pointer"}} onClick={()=>nav(`#/class/${c.id}`)}>
            <div>
              <p style={{margin:0,fontWeight:600}}>{c.name}</p>
            </div>
            <span style={{color:"#aaa",fontSize:20}}>›</span>
          </div>
        ))
      }
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASS DETAIL
// ══════════════════════════════════════════════════════════════════════════════
function ClassDetail({ classId, nav, userId }) {
  const [cls,      setCls]      = useState(null);
  const [students, setStudents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [newStud,  setNewStud]  = useState("");
  const [stitle,   setStitle]   = useState("");
  const [sdate,    setSdate]    = useState(new Date().toISOString().split("T")[0]);
  const [tab,      setTab]      = useState("alunos");
  const [copied,   setCopied]   = useState(false);

  const load = useCallback(async () => {
    const [c, st, se] = await Promise.all([
      get("classes",  `select=*&id=eq.${classId}`),
      get("students", `select=*&class_id=eq.${classId}&order=name.asc`),
      get("sessions", `select=*&class_id=eq.${classId}&order=date.desc`),
    ]);
    setCls(Array.isArray(c) ? c[0] : null);
    setStudents(Array.isArray(st) ? st : []);
    setSessions(Array.isArray(se) ? se : []);
  }, [classId]);

  useEffect(() => { load(); }, [load]);

  const addStudent = async () => {
    if (!newStud.trim()) return;
    await post("students", { class_id: classId, name: newStud.trim(), enrolled: true });
    setNewStud(""); load();
  };

  const toggleEnroll = async (s) => { await patch("students", { enrolled: !s.enrolled }, `id=eq.${s.id}`); load(); };
  const removeStudent = async (id) => { if (!confirm("Remover aluno?")) return; await del("students", `id=eq.${id}`); load(); };
  const createSession = async () => {
    if (!stitle.trim()) return;
    await post("sessions", { class_id: classId, title: stitle.trim(), date: sdate });
    setStitle(""); load();
  };
  const deleteSession = async (id) => { if (!confirm("Excluir aula?")) return; await del("sessions", `id=eq.${id}`); load(); };

  const copyLink = () => {
    if (!cls) return;
    const p = new URLSearchParams({ url: api.url, key: api.key });
    const link = `${location.origin}${location.pathname}#/ranking/${cls.public_token}?${p}`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (!cls) return <div style={S.page}><p style={{color:"#999"}}>Carregando...</p></div>;

  return (
    <div style={S.page}>
      <div style={S.bar}>
        <button style={S.ghost} onClick={()=>nav("#/")}>← Turmas</button>
        <h2 style={{margin:0,fontSize:18}}>{cls.name}</h2>
      </div>

      {/* Link público */}
      <div style={{background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:10,padding:12,marginBottom:16}}>
        <p style={{margin:"0 0 6px",fontSize:12,fontWeight:700,color:"#1d4ed8"}}>🔗 Link público do ranking (para os alunos)</p>
        <p style={{margin:"0 0 8px",fontSize:10.5,color:"#3b82f6",wordBreak:"break-all",fontFamily:"monospace"}}>
          {`${location.origin}${location.pathname}#/ranking/${cls.public_token}?url=...`}
        </p>
        <button style={{...S.btn,fontSize:12,padding:"5px 12px"}} onClick={copyLink}>
          {copied ? "✓ Link copiado!" : "📋 Copiar link completo"}
        </button>
      </div>

      {/* Tabs */}
      <div style={{display:"flex",gap:8,marginBottom:16}}>
        {[["alunos",`👥 Alunos (${students.length})`],["aulas",`📅 Aulas (${sessions.length})`]].map(([k,lbl]) => (
          <button key={k} style={tab===k?S.btn:S.ghost} onClick={()=>setTab(k)}>{lbl}</button>
        ))}
      </div>

      {/* ── Tab Alunos ── */}
      {tab === "alunos" && (<>
        <div style={{display:"flex",gap:8,marginBottom:12}}>
          <input style={{...S.inp,flex:1,margin:0}} placeholder="Nome do aluno" value={newStud} onChange={e=>setNewStud(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addStudent()} />
          <button style={S.btn} onClick={addStudent}>Adicionar</button>
        </div>
        {students.map(s => (
          <div key={s.id} style={{...S.card,display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 14px",marginBottom:8}}>
            <span style={{fontWeight:500}}>{s.name}</span>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <button onClick={()=>toggleEnroll(s)} style={{background:s.enrolled?"#dcfce7":"#f3f4f6",color:s.enrolled?"#15803d":"#999",border:"none",borderRadius:20,padding:"3px 10px",fontSize:12,fontWeight:600,cursor:"pointer"}}>
                {s.enrolled?"✓ Matriculado":"○ Sem matrícula"}
              </button>
              <button style={{background:"#fee2e2",color:"#dc2626",border:"none",borderRadius:6,padding:"4px 8px",cursor:"pointer"}} onClick={()=>removeStudent(s.id)}>✕</button>
            </div>
          </div>
        ))}
        {students.length===0 && <p style={{color:"#aaa",textAlign:"center"}}>Nenhum aluno cadastrado.</p>}
        <div style={{background:"#fefce8",border:"1px solid #fef08a",borderRadius:8,padding:10,marginTop:8,fontSize:12,color:"#713f12"}}>
          💡 Ao adicionar um aluno, ele já é marcado como <strong>Matriculado (+{PTS.enrollment}pts)</strong>. Clique no botão para alternar.
        </div>
      </>)}

      {/* ── Tab Aulas ── */}
      {tab === "aulas" && (<>
        <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
          <input style={{...S.inp,flex:1,margin:0,minWidth:140}} placeholder="Título da aula (ex: Lição 5)" value={stitle} onChange={e=>setStitle(e.target.value)} />
          <input style={{...S.inp,margin:0,width:145}} type="date" value={sdate} onChange={e=>setSdate(e.target.value)} />
          <button style={S.btn} onClick={createSession}>Criar Aula</button>
        </div>
        {sessions.map(s => (
          <div key={s.id} style={{...S.card,display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 14px",marginBottom:8}}>
            <div>
              <p style={{margin:0,fontWeight:600}}>{s.title}</p>
              <p style={{margin:0,fontSize:12,color:"#888"}}>{new Date(s.date+"T12:00:00").toLocaleDateString("pt-BR")}</p>
            </div>
            <div style={{display:"flex",gap:8}}>
              <button style={S.btn} onClick={()=>nav(`#/class/${classId}/session/${s.id}`)}>📝 Registrar</button>
              <button style={{background:"#fee2e2",color:"#dc2626",border:"none",borderRadius:6,padding:"4px 8px",cursor:"pointer"}} onClick={()=>deleteSession(s.id)}>✕</button>
            </div>
          </div>
        ))}
        {sessions.length===0 && <p style={{color:"#aaa",textAlign:"center"}}>Nenhuma aula criada.</p>}
      </>)}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SESSION DETAIL — registro de presença
// ══════════════════════════════════════════════════════════════════════════════
function SessionDetail({ classId, sessionId, nav }) {
  const [session,  setSession]  = useState(null);
  const [students, setStudents] = useState([]);
  const [records,  setRecords]  = useState({});
  const [saving,   setSaving]   = useState(false);
  const [saved,    setSaved]    = useState("");
  const [errMsg,   setErrMsg]   = useState("");

  const load = useCallback(async () => {
    const [se, st, re] = await Promise.all([
      get("sessions",        `select=*&id=eq.${sessionId}`),
      get("students",        `select=*&class_id=eq.${classId}&order=name.asc`),
      get("session_records", `select=*&session_id=eq.${sessionId}`),
    ]);
    setSession(Array.isArray(se) ? se[0] : null);
    const studs = Array.isArray(st) ? st : [];
    setStudents(studs);
    const recs = {};
    studs.forEach(s => { recs[s.id] = { session_id: sessionId, student_id: s.id, present: false, visitors: 0, visitors_ne: 0, participations: 0 }; });
    if (Array.isArray(re)) re.forEach(r => { recs[r.student_id] = { ...recs[r.student_id], ...r }; });
    setRecords(recs);
  }, [classId, sessionId]);

  useEffect(() => { load(); }, [load]);

  const upd = (sid, field, val) => setRecords(prev => ({ ...prev, [sid]: { ...prev[sid], [field]: val } }));

  const save = async () => {
    setSaving(true);
    try {
      const payload = Object.values(records).map(r => ({
        session_id: sessionId, student_id: r.student_id,
        present: r.present, visitors: r.visitors||0, visitors_ne: r.visitors_ne||0, participations: r.participations||0,
      }));
      const res = await fetch(`${api.url}/rest/v1/session_records?on_conflict=session_id,student_id`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: api.key,
          Authorization: `Bearer ${api.token || api.key}`,
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        const msg = err?.message || err?.hint || JSON.stringify(err);
        if (msg.includes("visitors_ne")) {
          setSaved("err");
          setErrMsg('❌ Coluna "visitors_ne" não existe no banco.\n\nRode este SQL no Supabase → SQL Editor:\n\nalter table session_records add column if not exists visitors_ne int default 0;');
        } else {
          setSaved("err");
          setErrMsg(`❌ Erro ao salvar:\n${msg}`);
        }
        return;
      }
      setSaved("ok");
      setErrMsg("");
    } catch(e) {
      setSaved("err");
      setErrMsg(`❌ Erro de conexão: ${e.message}`);
    } finally {
      setSaving(false);
      setTimeout(() => setSaved(""), 6000);
    }
  };

  const pts = r => (r.present?PTS.presence:0) + (r.visitors||0)*PTS.visitor + (r.visitors_ne||0)*PTS.visitor_ne + (r.participations||0)*PTS.participation;
  const total = Object.values(records).reduce((a,r) => a+pts(r), 0);

  if (!session) return <div style={S.page}><p style={{color:"#999"}}>Carregando...</p></div>;

  return (
    <div style={S.page}>
      <div style={S.bar}>
        <button style={S.ghost} onClick={()=>nav(`#/class/${classId}`)}>← Voltar</button>
        <div style={{textAlign:"right"}}>
          <p style={{margin:0,fontWeight:700,fontSize:16}}>{session.title}</p>
          <p style={{margin:0,fontSize:12,color:"#888"}}>{new Date(session.date+"T12:00:00").toLocaleDateString("pt-BR")}</p>
        </div>
      </div>

      <div style={{display:"flex",gap:12,marginBottom:12,flexWrap:"wrap",fontSize:12}}>
        <span style={{background:"#f0fdf4",color:"#166534",padding:"4px 10px",borderRadius:20,fontWeight:600}}>✅ Presença +{PTS.presence}pts</span>
        <span style={{background:"#eff6ff",color:"#1e40af",padding:"4px 10px",borderRadius:20,fontWeight:600}}>👥 Visitante evangélico +{PTS.visitor}pts</span>
        <span style={{background:"#fff7ed",color:"#9a3412",padding:"4px 10px",borderRadius:20,fontWeight:600}}>🙏 Visitante não evangélico +{PTS.visitor_ne}pts</span>
        <span style={{background:"#fdf4ff",color:"#6b21a8",padding:"4px 10px",borderRadius:20,fontWeight:600}}>🙋 Participação +{PTS.participation}pts</span>
      </div>

      <div style={{overflowX:"auto"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}>
          <thead>
            <tr style={{background:"#f8f9fa",borderBottom:"2px solid #e9ecef"}}>
              <th style={{...S.th,textAlign:"left",minWidth:120}}>Aluno</th>
              <th style={S.th}>Presença</th>
              <th style={S.th}>Visit. Evang.</th>
              <th style={S.th}>Visit. N. Evang.</th>
              <th style={S.th}>Participações</th>
              <th style={{...S.th,color:"#4f46e5"}}>Pts aula</th>
            </tr>
          </thead>
          <tbody>
            {students.map(s => {
              const r = records[s.id] || { present:false, visitors:0, participations:0 };
              const p = pts(r);
              return (
                <tr key={s.id} style={{borderBottom:"1px solid #f0f0f0",background:r.present?"#f0fdf4":"white",transition:"background 0.2s"}}>
                  <td style={{...S.td,fontWeight:500}}>{s.name}</td>
                  <td style={{...S.td,textAlign:"center"}}>
                    <input type="checkbox" checked={r.present} onChange={e=>upd(s.id,"present",e.target.checked)}
                      style={{width:20,height:20,cursor:"pointer",accentColor:"#4f46e5"}} />
                  </td>
                  <td style={{...S.td,textAlign:"center"}}>
                    <input type="number" min="0" max="20" value={r.visitors}
                      onChange={e=>upd(s.id,"visitors",Math.max(0,parseInt(e.target.value)||0))}
                      style={S.num} />
                  </td>
                  <td style={{...S.td,textAlign:"center"}}>
                    <input type="number" min="0" max="20" value={r.visitors_ne||0}
                      onChange={e=>upd(s.id,"visitors_ne",Math.max(0,parseInt(e.target.value)||0))}
                      style={{...S.num, borderColor:"#fed7aa"}} />
                  </td>
                  <td style={{...S.td,textAlign:"center"}}>
                    <input type="number" min="0" max="20" value={r.participations}
                      onChange={e=>upd(s.id,"participations",Math.max(0,parseInt(e.target.value)||0))}
                      style={S.num} />
                  </td>
                  <td style={{...S.td,textAlign:"center",fontWeight:700,color:p>0?"#4f46e5":"#bbb"}}>{p}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{background:"#f5f3ff",borderTop:"2px solid #e0e7ff"}}>
              <td colSpan={4} style={{...S.td,fontWeight:700,textAlign:"right",color:"#4f46e5"}}>Total de pontos distribuídos:</td>
              <td style={{...S.td,fontWeight:800,textAlign:"center",color:"#4f46e5",fontSize:16}}>{total}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {students.length===0 && <p style={{color:"#aaa",textAlign:"center",marginTop:16}}>Nenhum aluno na turma.</p>}

      {errMsg && <pre style={{background:"#fef2f2",border:"1px solid #fecaca",borderRadius:8,padding:12,fontSize:12,color:"#dc2626",whiteSpace:"pre-wrap",marginTop:12}}>{errMsg}</pre>}
      <button style={{...S.btn,width:"100%",marginTop:16,padding:14,fontSize:15,background:saved==="err"?"#dc2626":S.btn.background}} onClick={save} disabled={saving}>
        {saving?"Salvando...":saved==="ok"?"✓ Registros salvos com sucesso!":saved==="err"?"❌ Erro ao salvar — veja acima":"💾 Salvar Registros"}
      </button>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PUBLIC RANKING
// ══════════════════════════════════════════════════════════════════════════════
function PublicRanking({ token }) {
  const [cls,      setCls]    = useState(null);
  const [ranking,  setRanking]= useState([]);
  const [loading,  setLoading]= useState(true);
  const [notFound, setNF]     = useState(false);
  const [ready,    setReady]  = useState(configured);
  const [lastUpd,  setLastUpd]= useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const clsArr = await get("classes", `select=*&public_token=eq.${token}`);
    const c = Array.isArray(clsArr) ? clsArr[0] : null;
    if (!c) { setNF(true); setLoading(false); return; }
    setCls(c);

    const [studArr, sessArr] = await Promise.all([
      get("students", `select=*&class_id=eq.${c.id}&order=name.asc`),
      get("sessions", `select=*&class_id=eq.${c.id}`),
    ]);
    const studs = Array.isArray(studArr) ? studArr : [];
    const sessIds = Array.isArray(sessArr) ? sessArr.map(s=>s.id) : [];

    let recs = [];
    if (sessIds.length > 0) {
      const recArr = await get("session_records", `select=*&session_id=in.(${sessIds.join(",")})`);
      recs = Array.isArray(recArr) ? recArr : [];
    }

    const ranked = studs.map(s => {
      const myR = recs.filter(r => r.student_id === s.id);
      const enrollment   = s.enrolled ? PTS.enrollment : 0;
      const presence     = myR.filter(r=>r.present).length * PTS.presence;
      const visitors     = myR.reduce((a,r)=>a+(r.visitors||0),0) * PTS.visitor;
      const visitors_ne  = myR.reduce((a,r)=>a+(r.visitors_ne||0),0) * PTS.visitor_ne;
      const participations = myR.reduce((a,r)=>a+(r.participations||0),0) * PTS.participation;
      return { ...s, total: enrollment+presence+visitors+visitors_ne+participations,
        presences: myR.filter(r=>r.present).length,
        visitors_total: myR.reduce((a,r)=>a+(r.visitors||0),0),
        visitors_ne_total: myR.reduce((a,r)=>a+(r.visitors_ne||0),0),
        part_total: myR.reduce((a,r)=>a+(r.participations||0),0) };
    }).sort((a,b)=>b.total-a.total);

    setRanking(ranked);
    setLastUpd(new Date().toLocaleTimeString("pt-BR"));
    setLoading(false);
  }, [token]);

  useEffect(() => { if (ready) { load(); const i=setInterval(load,30000); return ()=>clearInterval(i); } }, [load, ready]);

  if (!ready) return (
    <div style={S.center}>
      <div style={{...S.card,maxWidth:360,width:"100%"}}>
        <div style={{textAlign:"center",marginBottom:16}}>
          <div style={{fontSize:44}}>🏆</div>
          <h3 style={{margin:"4px 0"}}>EBD Ranking</h3>
          <p style={{margin:0,fontSize:13,color:"#666"}}>Informe as credenciais para visualizar</p>
        </div>
        <input style={S.inp} placeholder="Supabase URL" value={url} onChange={e=>setUrl(e.target.value)} />
        <input style={S.inp} placeholder="Anon Key" value={key} onChange={e=>setKey(e.target.value)} />
        <button style={{...S.btn,width:"100%"}} disabled={!url||!key} onClick={()=>{onConfigure(url,key);setReady(true);}}>Ver Ranking</button>
      </div>
    </div>
  );

  const MEDALS = ["🥇","🥈","🥉"];
  const GOLD   = "linear-gradient(135deg,#fde68a,#f59e0b)";
  const SILVER = "linear-gradient(135deg,#e2e8f0,#94a3b8)";
  const BRONZE = "linear-gradient(135deg,#fcd9ab,#b45309)";
  const BGSM   = [GOLD, SILVER, BRONZE];

  return (
    <div style={{minHeight:"100vh",background:"linear-gradient(160deg,#0f172a,#1e1b4b)",padding:"0 0 48px"}}>
      <div style={{maxWidth:560,margin:"0 auto",padding:"0 16px"}}>

        {/* Header */}
        <div style={{textAlign:"center",padding:"32px 0 24px",color:"white"}}>
          <div style={{fontSize:56}}>🏆</div>
          <h1 style={{margin:"4px 0",fontSize:28,letterSpacing:-0.5}}>Ranking EBD</h1>
          <h2 style={{margin:0,fontSize:15,fontWeight:400,opacity:0.6}}>{cls?.name||""}</h2>
          {lastUpd && <p style={{margin:"8px 0 0",fontSize:11,opacity:0.35}}>Atualizado às {lastUpd} · atualiza a cada 30s</p>}
        </div>

        {fetchErr && <div style={{background:"#fef2f2",border:"1px solid #fecaca",borderRadius:10,padding:14,marginBottom:16,color:"#dc2626",fontSize:13}}>{fetchErr}</div>}
        {loading && <div style={{textAlign:"center",color:"rgba(255,255,255,0.4)",padding:32}}>Carregando...</div>}
        {!loading && notFound && <div style={{textAlign:"center",color:"rgba(255,255,255,0.4)",padding:32}}>Turma não encontrada.</div>}
        {!loading && !notFound && !fetchErr && ranking.length===0 && <div style={{textAlign:"center",color:"rgba(255,255,255,0.4)",padding:32}}>Nenhum aluno cadastrado ainda.</div>}

        {ranking.map((s,i) => (
          <div key={s.id} style={{
            background: i<3 ? BGSM[i] : "rgba(255,255,255,0.07)",
            borderRadius:16, padding:"14px 18px", marginBottom:10,
            display:"flex", alignItems:"center", gap:14,
            boxShadow: i===0?"0 4px 24px rgba(251,191,36,0.35)":i===1?"0 4px 16px rgba(148,163,184,0.2)":"none",
          }}>
            <span style={{fontSize:32,minWidth:44,textAlign:"center",color:i<3?"#1a1a1a":"white"}}>
              {i<3?MEDALS[i]:<span style={{fontSize:16,fontWeight:700}}>#{i+1}</span>}
            </span>
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:700,fontSize:17,color:i<3?"#1a1a1a":"white"}}>{s.name}</p>
              <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:3}}>
                {s.enrolled     && <span style={{fontSize:10,background:"rgba(0,0,0,0.1)",borderRadius:10,padding:"1px 7px",color:i<3?"#1a1a1a":"rgba(255,255,255,0.6)"}}>📋 matrícula</span>}
                {s.presences>0  && <span style={{fontSize:10,background:"rgba(0,0,0,0.1)",borderRadius:10,padding:"1px 7px",color:i<3?"#1a1a1a":"rgba(255,255,255,0.6)"}}>✅ {s.presences} pres.</span>}
                {s.visitors_total>0 && <span style={{fontSize:10,background:"rgba(0,0,0,0.1)",borderRadius:10,padding:"1px 7px",color:i<3?"#1a1a1a":"rgba(255,255,255,0.6)"}}>👥 {s.visitors_total} evang.</span>}
                {s.visitors_ne_total>0 && <span style={{fontSize:10,background:"rgba(0,0,0,0.1)",borderRadius:10,padding:"1px 7px",color:i<3?"#1a1a1a":"rgba(255,255,255,0.6)"}}>🙏 {s.visitors_ne_total} n.evang.</span>}
                {s.part_total>0 && <span style={{fontSize:10,background:"rgba(0,0,0,0.1)",borderRadius:10,padding:"1px 7px",color:i<3?"#1a1a1a":"rgba(255,255,255,0.6)"}}>🙋 {s.part_total} part.</span>}
              </div>
            </div>
            <div style={{textAlign:"right"}}>
              <span style={{fontWeight:800,fontSize:26,color:i<3?"#1a1a1a":"white"}}>{s.total}</span>
              <span style={{fontSize:11,color:i<3?"rgba(0,0,0,0.5)":"rgba(255,255,255,0.4)",marginLeft:3}}>pts</span>
            </div>
          </div>
        ))}

        {/* Tabela de pontuação */}
        {!loading && !notFound && (
          <div style={{marginTop:24,background:"rgba(255,255,255,0.05)",borderRadius:12,padding:16}}>
            <p style={{margin:"0 0 10px",fontWeight:700,color:"rgba(255,255,255,0.7)",fontSize:13}}>📊 Sistema de pontuação</p>
            {[["📋","Matrícula (única)",PTS.enrollment],["✅","Presença por aula",PTS.presence],["👥","Visitante evangélico",PTS.visitor],["🙏","Visitante não evangélico",PTS.visitor_ne],["🙋","Participação na aula",PTS.participation]].map(([icon,label,pts])=>(
              <div key={label} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 0",borderBottom:"1px solid rgba(255,255,255,0.05)"}}>
                <span style={{color:"rgba(255,255,255,0.55)",fontSize:12}}>{icon} {label}</span>
                <span style={{fontWeight:700,color:"#a78bfa",fontSize:13}}>+{pts} pts</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Estilos base ──────────────────────────────────────────────────────────────
const S = {
  center: {display:"flex",justifyContent:"center",alignItems:"center",minHeight:"100vh",padding:16,background:"#f1f5f9"},
  page:   {maxWidth:740,margin:"0 auto",padding:16},
  card:   {background:"white",borderRadius:12,padding:20,boxShadow:"0 1px 8px rgba(0,0,0,0.08)"},
  bar:    {display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16,gap:12},
  lbl:    {display:"block",fontSize:12,fontWeight:600,color:"#555",marginBottom:3},
  inp:    {width:"100%",padding:"10px 12px",border:"1px solid #e2e8f0",borderRadius:8,fontSize:14,margin:"0 0 10px",boxSizing:"border-box"},
  num:    {width:62,padding:"6px 4px",border:"1px solid #e2e8f0",borderRadius:6,fontSize:14,textAlign:"center"},
  btn:    {background:"#4f46e5",color:"white",border:"none",borderRadius:8,padding:"9px 16px",cursor:"pointer",fontSize:14,fontWeight:600,whiteSpace:"nowrap"},
  ghost:  {background:"transparent",color:"#4f46e5",border:"1px solid #e2e8f0",borderRadius:8,padding:"8px 14px",cursor:"pointer",fontSize:14},
  th:     {padding:"10px 12px",fontWeight:700,fontSize:13,textAlign:"center",whiteSpace:"nowrap"},
  td:     {padding:"10px 12px"},
};