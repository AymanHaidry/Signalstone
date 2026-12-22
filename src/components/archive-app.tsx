"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BookOpen, ChevronDown, ChevronLeft,
  ChevronRight, CircleHelp, Clock3, Compass, FileText, Filter, Fingerprint,
  Globe2, Heart, Landmark, LockKeyhole, LogIn, MapPin, Menu, Plus, Search,
  ShieldCheck, Sparkles, TreeDeciduous, Users, X
} from "lucide-react";
import { getSupabase, type Person } from "@/lib/supabase";

type DemoPerson = Person & { generation: string; initials: string; accent: string };
const demoPeople: DemoPerson[] = [
  { id:"demo-1", display_name:"The first chapter", birth_year:null, death_year:null, summary:"Begin with a name, a place, or a story. This is a demonstration profile, not a real family record.", branch:"Origins", visibility:"public", generation:"Origins", initials:"01", accent:"sage" },
  { id:"demo-2", display_name:"A life remembered", birth_year:null, death_year:null, summary:"A space for a biography assembled from memories and carefully cited records.", branch:"North branch", visibility:"public", generation:"First generation", initials:"02", accent:"clay" },
  { id:"demo-3", display_name:"A story continued", birth_year:null, death_year:null, summary:"Family history is more than dates. Preserve the details that make a life recognisable.", branch:"South branch", visibility:"public", generation:"First generation", initials:"03", accent:"blue" },
  { id:"demo-4", display_name:"The next generation", birth_year:null, death_year:null, summary:"Connect descendants without losing the context of the generations before them.", branch:"North branch", visibility:"public", generation:"Second generation", initials:"04", accent:"gold" },
  { id:"demo-5", display_name:"Across places", birth_year:null, death_year:null, summary:"Record the towns, journeys and homes that connect one chapter to another.", branch:"South branch", visibility:"public", generation:"Second generation", initials:"05", accent:"sage" },
];

const sections = [
  { id:"overview", label:"Overview", icon:Landmark },
  { id:"tree", label:"Family tree", icon:TreeDeciduous },
  { id:"people", label:"People", icon:Users },
  { id:"timeline", label:"Timeline", icon:Clock3 },
  { id:"places", label:"Places", icon:MapPin },
  { id:"archive", label:"Archive", icon:BookOpen },
  { id:"research", label:"Research notes", icon:FileText },
];

export default function ArchiveApp() {
  const [section, setSection] = useState("overview");
  const [people, setPeople] = useState<DemoPerson[]>(demoPeople);
  const [selected, setSelected] = useState<DemoPerson | null>(null);
  const [query, setQuery] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [summary, setSummary] = useState("");
  const [branch, setBranch] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const supabase = useMemo(() => getSupabase(), []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUserEmail(data.session?.user.email ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUserEmail(session?.user.email ?? null));
    supabase.from("people").select("id,display_name,birth_year,death_year,summary,branch,visibility").order("display_name").then(({ data, error }) => {
      if (data && data.length) setPeople(data.map((p, i) => ({ ...p, generation:"Family record", initials:String(i+1).padStart(2,"0"), accent:["sage","clay","blue","gold"][i%4] })));
      if (error) setNotice("Connected, but the people table is not ready yet. Follow the setup guide.");
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  const filtered = people.filter(p => (p.display_name + " " + (p.branch ?? "") + " " + (p.summary ?? "")).toLowerCase().includes(query.toLowerCase()));
  const setPage = (id: string) => { setSection(id); setSelected(null); setNotice(""); };

  async function addPerson(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const payload = { display_name:name.trim(), birth_year:year ? Number(year) : null, summary:summary.trim() || null, branch:branch.trim() || null, visibility:"family" as const, ...(supabase && userEmail ? { created_by:(await supabase.auth.getUser()).data.user?.id ?? null } : {}) };
    if (supabase && userEmail) {
      const { data, error } = await supabase.from("people").insert(payload).select().single();
      if (error) { setNotice(error.message); setBusy(false); return; }
      const person = { ...data, generation:"Family record", initials:String(people.length+1).padStart(2,"0"), accent:"sage" };
      setPeople(current => [...current, person]);
      setSelected(person);
    } else {
      const person: DemoPerson = { id:"local-"+Date.now(), ...payload, death_year:null, visibility:"family", generation:"Local draft", initials:String(people.length+1).padStart(2,"0"), accent:"sage" };
      setPeople(current => [...current, person]);
      setSelected(person);
      setNotice("Saved in this browser session only. Connect Supabase and sign in to save family records permanently.");
    }
    setName(""); setYear(""); setSummary(""); setBranch(""); setShowAdd(false); setBusy(false);
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setNotice("Add your Supabase URL and anon key to .env.local first."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setNotice(error ? error.message : "Signed in.");
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setUserEmail(null);
    setNotice("Signed out.");
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage("overview")} aria-label="Go to overview">
          <span className="brand-mark"><TreeDeciduous size={21} strokeWidth={1.5}/></span>
          <span><b>THE FAMILY</b><small>ARCHIVE · EST. 2026</small></span>
        </button>
        <div className="side-caption">COLLECTION</div>
        <nav className="side-nav">
          {sections.map(({id,label,icon:Icon}) => <button key={id} className={section===id?"nav-item active":"nav-item"} onClick={() => setPage(id)}><Icon size={17} strokeWidth={1.65}/><span>{label}</span>{id==="tree" && <span className="nav-count">↗</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card"><div className="privacy-icon"><ShieldCheck size={16}/></div><div><b>Private by design</b><p>Family records stay protected.</p></div></div>
          <button className="profile-button" onClick={() => setShowLogin(true)}><span className="profile-avatar">A</span><span className="profile-copy"><b>{userEmail ? userEmail.split("@")[0] : "Family member"}</b><small>{userEmail ? "Signed in" : "Member access"}</small></span><ChevronRight size={16}/></button>
        </div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <div className="breadcrumbs"><span>COLLECTION</span><ChevronRight size={13}/><b>{sections.find(s=>s.id===section)?.label.toUpperCase()}</b></div>
          <div className="top-actions"><span className="status-dot"/><span className="status-text">ARCHIVE IN DEVELOPMENT</span><button className="icon-button" onClick={() => setShowLogin(true)} aria-label="Member sign in"><LockKeyhole size={17}/></button></div>
        </header>

        {notice && <div className="notice"><CircleHelp size={15}/>{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss"><X size={14}/></button></div>}

        {section==="overview" && <div className="page-content">
          <div className="eyebrow"><span className="eyebrow-line"/><span>A RECORD OF WHERE WE COME FROM</span></div>
          <section className="hero">
            <div className="hero-copy">
              <p className="overline">A FAMILY, IN MANY CHAPTERS</p>
              <h1>Every life<br/>leaves a <i>trace.</i></h1>
              <p className="hero-intro">A considered home for the names, places, photographs and stories that make a family. Collected with care. Passed on with meaning.</p>
              <div className="hero-actions"><button className="button-primary" onClick={()=>setPage("tree")}>Explore the family tree <ArrowUpRight size={16}/></button><button className="button-text" onClick={()=>setPage("archive")}>Visit the archive <ArrowRight size={15}/></button></div>
            </div>
            <div className="hero-art" aria-label="Abstract archival tree illustration">
              <div className="art-stamp">FAMILY<br/>HISTORY<br/><span>VOL. I</span></div>
              <div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-ring ring-three"/>
              <svg className="tree-art" viewBox="0 0 440 500" role="img" aria-label="Line illustration of a branching tree"><path d="M220 470 C216 390 228 330 218 260 C208 200 171 150 120 100 M219 275 C252 218 300 170 342 118 M215 340 C170 300 120 280 75 250 M222 225 C222 165 220 105 225 45 M298 178 C300 130 287 92 270 62 M135 114 C118 84 91 64 61 49 M340 120 C365 95 382 73 390 45" /><path d="M220 450 C185 455 155 468 130 490 M220 450 C252 460 276 476 292 495" className="fine-branch"/></svg>
              <div className="art-note note-top">ORIGINS <span>01</span></div><div className="art-note note-bottom">MEMORY / PLACE / TIME</div>
            </div>
          </section>
          <div className="section-rule"><span>THE COLLECTION</span><span>01 — 04</span></div>
          <section className="feature-grid">
            <button className="feature-card feature-tree" onClick={()=>setPage("tree")}><span className="feature-number">01 / EXPLORE</span><TreeDeciduous size={25}/><b>Family tree</b><p>Follow the branches. Discover how every story connects.</p><span className="feature-link">Open the tree <ArrowUpRight size={14}/></span></button>
            <button className="feature-card" onClick={()=>setPage("people")}><span className="feature-number">02 / DISCOVER</span><Users size={24}/><b>People & profiles</b><p>Meet the people behind the names, one life at a time.</p><span className="feature-link">Browse people <ArrowUpRight size={14}/></span></button>
            <button className="feature-card" onClick={()=>setPage("timeline")}><span className="feature-number">03 / TRACE</span><Clock3 size={24}/><b>Time & journeys</b><p>Trace milestones, migrations and the moments in between.</p><span className="feature-link">View timeline <ArrowUpRight size={14}/></span></button>
            <button className="feature-card" onClick={()=>setPage("archive")}><span className="feature-number">04 / PRESERVE</span><BookOpen size={24}/><b>The archive</b><p>Keep photographs, documents and memories together.</p><span className="feature-link">Enter archive <ArrowUpRight size={14}/></span></button>
          </section>
          <section className="closing-note"><div className="closing-icon"><Sparkles size={18}/></div><div><span>THE ARCHIVE PRINCIPLE</span><p>History should be beautiful to explore, rigorous about what it knows, and honest about what it does not.</p></div><span className="closing-mark">✳</span></section>
        </div>}

        {section!=="overview" && <div className="page-content inner-page">
          <div className="eyebrow"><span className="eyebrow-line"/><span>THE FAMILY ARCHIVE / {sections.find(s=>s.id===section)?.label.toUpperCase()}</span></div>
          <div className="inner-heading"><div><p className="overline">A LIVING COLLECTION</p><h1>{section==="tree"?"The family tree":section==="people"?"People & profiles":section==="timeline"?"A timeline":section==="places"?"Places & journeys":section==="archive"?"The archive":"Research notes"}</h1><p className="inner-lede">{section==="tree"?"Every branch begins with a connection. Explore the structure, then open a profile to learn more.":section==="people"?"A growing index of the people whose stories belong in this collection.":section==="timeline"?"A chronology of lives, milestones and the places in between.":section==="places"?"The towns, cities and landscapes that form the geography of a family.":section==="archive"?"Photographs, letters, certificates and keepsakes, preserved with their context.":"A transparent record of sources, open questions and facts still waiting to be verified."}</p></div><button className="button-primary compact" onClick={()=>setShowAdd(true)}><Plus size={16}/> Add a person</button></div>
          <div className="toolbar"><div className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search names, branches, stories..." /></div><button className="filter-button" onClick={()=>setQuery("")}><Filter size={15}/> Clear filters</button><span className="result-count">{filtered.length} RECORDS</span></div>
          {section==="tree" ? <div className="tree-stage"><div className="tree-label">ILLUSTRATIVE STRUCTURE · DEMO RECORDS</div><div className="tree-level"><div className="tree-node root-node" onClick={()=>setSelected(filtered[0]??null)}><span className="node-kicker">THE BEGINNING</span><b>Family origins</b><small>Start with a known ancestor</small></div></div><div className="tree-connect"><span/><span/></div><div className="tree-level two">{filtered.slice(1,3).map(p=><PersonNode key={p.id} person={p} onClick={()=>setSelected(p)}/>)}</div><div className="tree-connect lower"><span/><span/><span/><span/></div><div className="tree-level three">{filtered.slice(3).map(p=><PersonNode key={p.id} person={p} onClick={()=>setSelected(p)}/>)}</div><p className="tree-footnote">Demo structure only. Real family relationships will be added as sourced records.</p></div>
          : section==="people" ? <div className="people-grid">{filtered.map(p=><PersonCard key={p.id} person={p} onClick={()=>setSelected(p)}/>)}</div>
          : section==="timeline" ? <div className="empty-panel"><Clock3 size={28}/><h3>The timeline is ready for its first chapter.</h3><p>Add people and sourced life events to build a chronology. No dates are invented in this demo.</p><button className="button-text" onClick={()=>setShowAdd(true)}>Add the first person <ArrowRight size={15}/></button></div>
          : section==="places" ? <div className="empty-panel"><Compass size={28}/><h3>Every family has a geography.</h3><p>Places will connect hometowns, residences, migrations and meaningful locations.</p><span className="coming-label">PLACE INDEX · COMING WITH DATA MODEL</span></div>
          : section==="archive" ? <div className="archive-grid"><div className="archive-tile"><div className="archive-placeholder"><Landmark size={30}/></div><span>01 / DOCUMENTS</span><b>Records & papers</b><p>Certificates, letters and official records.</p></div><div className="archive-tile"><div className="archive-placeholder photo-placeholder"><Fingerprint size={30}/></div><span>02 / PHOTOGRAPHS</span><b>Photographic memory</b><p>Portraits and moments, with dates and context.</p></div><div className="archive-tile"><div className="archive-placeholder note-placeholder"><BookOpen size={30}/></div><span>03 / ORAL HISTORY</span><b>Stories & recollections</b><p>Memories preserved in the teller's own words.</p></div></div>
          : <div className="research-list"><div><span className="research-index">01</span><div><b>Source register</b><p>Every factual claim can point to a document, interview or publication.</p></div><span className="research-state">FOUNDATION</span></div><div><span className="research-index">02</span><div><b>Confidence & verification</b><p>Distinguish verified facts, family-reported details, estimates and unknowns.</p></div><span className="research-state">FOUNDATION</span></div><div><span className="research-index">03</span><div><b>Open questions</b><p>Keep unresolved identities and conflicting accounts visible without guessing.</p></div><span className="research-state">PLANNED</span></div></div>}
        </div>}
        <footer className="footer"><span>THE FAMILY ARCHIVE</span><span>BUILT TO REMEMBER · DESIGNED TO LAST</span><span>© 2026</span></footer>
      </section>

      {selected && <div className="drawer-backdrop" onClick={()=>setSelected(null)}><aside className="person-drawer" onClick={e=>e.stopPropagation()}><button className="drawer-close" onClick={()=>setSelected(null)}><X size={18}/></button><span className="drawer-kicker">ARCHIVE PROFILE · {selected.generation.toUpperCase()}</span><div className={"person-monogram "+selected.accent}>{selected.initials}</div><h2>{selected.display_name}</h2><p className="drawer-branch">{selected.branch || "Family collection"}</p><div className="drawer-divider"/><span className="drawer-label">BIOGRAPHY</span><p className="drawer-summary">{selected.summary || "No biography has been added yet."}</p><div className="drawer-facts"><div><span>DATES</span><b>{selected.birth_year ?? "—"} {selected.death_year ? "— "+selected.death_year : ""}</b></div><div><span>VISIBILITY</span><b>{selected.visibility}</b></div></div><div className="drawer-note"><ShieldCheck size={16}/> This is a demonstration record. Add sourced details when the family archive is configured.</div></aside></div>}

      {showAdd && <div className="modal-backdrop" onClick={()=>setShowAdd(false)}><form className="modal" onSubmit={addPerson} onClick={e=>e.stopPropagation()}><button type="button" className="drawer-close" onClick={()=>setShowAdd(false)}><X size={18}/></button><span className="drawer-kicker">CONTRIBUTE TO THE COLLECTION</span><h2>Add a person</h2><p className="modal-intro">Start with what you know. Unknown details can stay unknown.</p><label>Full name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Name as known to the family"/></label><div className="form-row"><label>Birth year<input inputMode="numeric" value={year} onChange={e=>setYear(e.target.value)} placeholder="Optional"/></label><label>Family branch<input value={branch} onChange={e=>setBranch(e.target.value)} placeholder="Optional"/></label></div><label>Short biography<textarea rows={3} value={summary} onChange={e=>setSummary(e.target.value)} placeholder="A few words, or leave this blank."/></label><div className="form-privacy"><LockKeyhole size={15}/> New records default to family-only visibility.</div><button className="button-primary submit-button" disabled={busy}>{busy?"Saving…":"Add to archive"} <ArrowRight size={16}/></button></form></div>}

      {showLogin && <div className="modal-backdrop" onClick={()=>setShowLogin(false)}><form className="modal login-modal" onSubmit={signIn} onClick={e=>e.stopPropagation()}><button type="button" className="drawer-close" onClick={()=>setShowLogin(false)}><X size={18}/></button><span className="drawer-kicker">A PRIVATE COLLECTION</span><h2>Family access</h2><p className="modal-intro">Sign in to contribute to the protected family archive.</p>{userEmail ? <><p className="signed-in">Signed in as <b>{userEmail}</b></p><button type="button" className="button-primary submit-button" onClick={signOut}>Sign out</button></> : <><label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Your password"/></label><button className="button-primary submit-button" disabled={busy}>{busy?"Signing in…":"Sign in"} <LogIn size={16}/></button></>}<p className="login-footnote">Authentication becomes active after Supabase setup. No account is created by this demo.</p></form></div>}
    </main>
  );
}

function PersonNode({person,onClick}:{person:DemoPerson;onClick:()=>void}) {
  return <button className="tree-node person-tree-node" onClick={onClick}><span className={"person-monogram small "+person.accent}>{person.initials}</span><b>{person.display_name}</b><small>{person.branch || person.generation}</small></button>;
}
function PersonCard({person,onClick}:{person:DemoPerson;onClick:()=>void}) {
  return <button className="person-card" onClick={onClick}><div className="person-card-top"><span className={"person-monogram "+person.accent}>{person.initials}</span><ArrowUpRight size={16}/></div><span className="person-card-branch">{person.branch || "FAMILY COLLECTION"}</span><b>{person.display_name}</b><p>{person.summary}</p><span className="person-card-foot">{person.generation}<ChevronRight size={14}/></span></button>;
}
