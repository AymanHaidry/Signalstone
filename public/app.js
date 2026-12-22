(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const KEY = 'signalstone-family-archive-v1';
  const emptyData = () => ({people:[],events:[],places:[],media:[],notes:[]});
  let data = emptyData(), supabase = null, user = null, mode = 'local', activeView = 'overview', modalType = null;
  let treeMode = 'all', archiveFilter = 'all';

  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-'+Date.now()+'-'+Math.random().toString(16).slice(2));
  const dateText = v => v ? new Date(v+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : 'Date unknown';
  const toast = msg => { const el=document.createElement('div'); el.className='toast'; el.textContent=msg; $('#toast-region').append(el); setTimeout(()=>el.remove(),3200); };
  const persistLocal = () => localStorage.setItem(KEY, JSON.stringify(data));
  const currentUserName = () => user?.email?.split('@')[0] || 'Family member';

  async function init() {
    $('#footer-year').textContent = new Date().getFullYear();
    try {
      const cfg = await fetch('/api/config').then(r=>r.json());
      if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase?.createClient) {
        supabase = window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
        mode='cloud';
        const {data:sessionData}=await supabase.auth.getSession();
        user=sessionData.session?.user || null;
        supabase.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;updateAccount();loadData();});
        $('#connection-state').innerHTML='<i></i> Secure database';
        $('#database-status').textContent='Supabase is configured. Confirm the schema and Row Level Security policies have been installed.';
        $('#auth-description').textContent='Sign in to access the shared family archive. New accounts require approval before they can view private records.';
      } else {
        $('#database-status').textContent='Supabase is not configured. The app is running in local workspace mode.';
      }
    } catch(e) { console.warn('Configuration unavailable; using local workspace.',e); }
    if(mode==='local') {
      try { data=JSON.parse(localStorage.getItem(KEY))||emptyData(); } catch { data=emptyData(); }
    } else await loadData();
    updateAccount(); renderAll();
  }

  async function loadData() {
    if(mode!=='cloud'||!supabase) return;
    const tables=['people','events','places','media','notes'];
    const results=await Promise.all(tables.map(t=>{
      let query=supabase.from(t).select('*').order('created_at',{ascending:true});
      if(!user && t!=='notes') query=query.eq('visibility','public');
      return query;
    }));
    let failed=false;
    results.forEach((r,i)=>{if(r.error){failed=true;console.error(tables[i],r.error);}else data[tables[i]]=r.data||[];});
    if(failed) toast('Some records could not load. Check the Supabase schema and access policies.');
    renderAll();
  }

  function updateAccount() {
    $('#account-name').textContent=user?currentUserName():'Guest access';
    $('#account-status').textContent=user?user.email:(mode==='cloud'?'Sign in to contribute':'Local workspace');
    $('.account-avatar').textContent=user?currentUserName().slice(0,1).toUpperCase():'?';
    $('#auth-actions').innerHTML=user?'<button class="button button-outline" id="sign-out">Sign out</button>':'<button class="button button-dark" id="sign-in">Sign in</button><button class="button button-outline" id="sign-up">Request access</button>';
  }

  function renderAll(){renderStats();renderPeople();renderTree();renderTimeline();renderPlaces();renderArchive();renderNotes();updateAccount();}
  function renderStats(){
    $('#stat-people').textContent=data.people.length;
    $('#stat-places').textContent=data.places.length;
    $('#stat-media').textContent=data.media.length;
    const roots=data.people.filter(p=>!p.parent_ids?.length);
    $('#stat-generations').textContent=data.people.length?new Set(data.people.map(p=>p.generation||1)).size:'—';
    $('#last-updated').textContent=data.people.length?'Growing with every contribution':'A new beginning';
  }
  function emptyState(icon,title,desc,action,label){return '<div class="empty-panel"><div class="empty-illustration">'+icon+'</div><h2>'+title+'</h2><p>'+desc+'</p><button class="button button-dark" data-action="'+action+'">'+label+'</button></div>';}
  function renderPeople(){
    const q=($('#people-search')?.value||'').toLowerCase(), filter=$('#people-filter')?.value||'all';
    const rows=data.people.filter(p=>(p.full_name||'').toLowerCase().includes(q)||(p.biography||'').toLowerCase().includes(q)).filter(p=>filter==='all'||(filter==='living'?!p.is_deceased:!!p.is_deceased));
    $('#people-grid').innerHTML=rows.length?rows.map(p=>'<article class="person-card" data-person="'+safe(p.id)+'"><div class="person-monogram">'+safe((p.full_name||'?').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</div><h3>'+safe(p.full_name)+'</h3><p>'+safe(p.short_bio||p.biography||'Family member')+'</p><div class="person-meta"><span>'+(p.is_deceased?'IN MEMORIAM':'FAMILY RECORD')+'</span><span>'+safe(p.birth_date?dateText(p.birth_date):'DATE UNKNOWN')+'</span></div></article>').join(''):emptyState('◉',q?'No matching people.':'No people added yet.',q?'Try another name or search term.':'Begin with someone whose story you want to preserve.','add-person','Add a person');
  }
  function renderTree(){
    const canvas=$('#tree-canvas');
    if(!data.people.length){canvas.innerHTML=emptyState('⑂','Your family tree begins here.','Add a person, then connect parents, children and partners. The tree will grow as your archive does.','add-person','Add the first person');return;}
    const people=data.people;
    const byId=new Map(people.map(p=>[p.id,p]));
    const memo=new Map();
    function generation(p,seen=new Set()){
      if(memo.has(p.id))return memo.get(p.id);
      if(seen.has(p.id))return 1;
      const next=new Set(seen);next.add(p.id);
      const parents=(p.parent_ids||[]).map(pid=>byId.get(pid)).filter(Boolean);
      const value=parents.length?Math.max(...parents.map(parent=>generation(parent,next)))+1:1;
      memo.set(p.id,value);return value;
    }
    const levels=new Map();
    people.forEach(p=>{const level=generation(p);if(!levels.has(level))levels.set(level,[]);levels.get(level).push(p);});
    const sorted=[...levels.entries()].sort((a,b)=>a[0]-b[0]);
    const maxRows=Math.max(...sorted.map(x=>x[1].length));
    const width=Math.max(canvas.clientWidth,sorted.length*250+90,760);
    const height=Math.max(430,maxRows*125+100);
    const positions=new Map();
    sorted.forEach(([level,items,col])=>{
      items.forEach((p,row)=>{
        const x=55+col*250;
        const y=48+row*125;
        positions.set(p.id,{x,y,cx:x+83,top:y,bottom:y+62});
      });
    });
    let paths='';
    people.forEach(child=>{
      const childPos=positions.get(child.id);
      (child.parent_ids||[]).forEach(pid=>{
        const parentPos=positions.get(pid);if(!parentPos||!childPos)return;
        const x1=parentPos.cx,y1=parentPos.bottom,x2=childPos.cx,y2=childPos.top;
        const mid=(y1+y2)/2;
        paths+='<path d="M '+x1+' '+y1+' C '+x1+' '+mid+', '+x2+' '+mid+', '+x2+' '+y2+'" fill="none" stroke="#b7beaa" stroke-width="1.5"/>';
      });
    });
    let nodes='';
    people.forEach(p=>{
      const pos=positions.get(p.id);
      nodes+='<button class="tree-person" data-person="'+safe(p.id)+'" style="left:'+pos.x+'px;top:'+pos.y+'px"><strong>'+safe(p.full_name)+'</strong><small>'+safe(p.is_deceased?'IN MEMORIAM':'FAMILY RECORD')+'</small></button>';
    });
    canvas.innerHTML='<div style="position:relative;width:'+width+'px;height:'+height+'px;min-width:100%"><svg class="tree-lines" viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="none">'+paths+'</svg>'+nodes+'</div>';
  }
  function renderTimeline(){
    const rows=data.events.slice().sort((a,b)=>(a.event_date||'9999').localeCompare(b.event_date||'9999'));
    $('#timeline-list').innerHTML=rows.length?rows.map(e=>'<article class="timeline-entry"><div class="timeline-year">'+safe(e.event_date?new Date(e.event_date+'T00:00:00').getFullYear():'Undated')+'</div><h3>'+safe(e.title)+'</h3><p>'+safe(e.description||'')+(e.person_id?' · '+safe(data.people.find(p=>p.id===e.person_id)?.full_name||''):'')+'</p></article>').join(''):emptyState('◷','Time will take shape here.','Add life events to bring the family history into focus.','add-event','＋ Add an event');
  }
  function renderPlaces(){
    $('#places-grid').innerHTML=data.places.length?data.places.map(p=>'<article class="place-card"><span class="place-icon">⌖</span><h3>'+safe(p.name)+'</h3><p>'+safe([p.region,p.country].filter(Boolean).join(', ')||p.description||'Family place')+'</p></article>').join(''):emptyState('⌖','Where has your story taken you?','Collect the places that shaped your family.','add-place','Add a place');
  }
  function renderArchive(){
    const rows=data.media.filter(m=>archiveFilter==='all'||m.kind===archiveFilter);
    $('#archive-count').textContent=rows.length+' item'+(rows.length===1?'':'s');
    $('#archive-grid').innerHTML=rows.length?rows.map(m=>'<article class="archive-item"><div class="archive-preview">'+(m.kind==='photo'?'▧':m.kind==='document'?'▤':'◌')+'</div><div class="archive-item-body"><h3>'+safe(m.title)+'</h3><p>'+safe(m.kind||'other').toUpperCase()+' · '+safe(m.description||'No description')+'</p></div></article>').join(''):emptyState('▤','A place for the original pieces.','Preserve a photograph, a letter, a certificate or an oral-history recording.','add-media','Add the first item');
  }
  function renderNotes(){
    $('#notes-list').innerHTML=data.notes.length?data.notes.map(n=>'<article class="note-card"><h3>'+safe(n.title)+'</h3><p>'+safe(n.body)+'</p></article>').join(''):'<div class="empty-inline">No research notes yet. Add a note when a question, source or discovery needs to be preserved.</div>';
  }

  function go(view){
    if(!$('#view-'+view))return;
    activeView=view;
    $$('.view').forEach(v=>v.classList.toggle('active',v.id==='view-'+view));
    $$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $('#crumb-current').textContent=({overview:'Overview',tree:'Family tree',people:'People',timeline:'Timeline',places:'Places',archive:'Archive',research:'Research notes',settings:'Settings & access'})[view]||view;
    $('#sidebar').classList.remove('open');window.scrollTo({top:0,behavior:'smooth'});
    if(view==='tree')renderTree();
  }

  const fields = {
    person:[['full_name','Full name','text',true],['display_name','Name used in the family','text',false],['birth_date','Date of birth (approximate is fine)','date',false],['death_date','Date of death','date',false],['birth_place','Place of birth','text',false],['short_bio','A short description','text',false],['biography','Life story / family recollection','textarea',false],['is_deceased','This person is deceased','checkbox',false],['visibility','Visibility','select',false,['restricted','family','public']]],
    event:[['title','Event title','text',true],['event_date','Date (approximate allowed)','date',false],['description','What happened?','textarea',false],['person_id','Related person','person-select',false],['visibility','Visibility','select',false,['restricted','family','public']]],
    place:[['name','Place name','text',true],['region','State / region','text',false],['country','Country','text',false],['description','Connection to the family','textarea',false],['visibility','Visibility','select',false,['restricted','family','public']]],
    media:[['title','Item title','text',true],['kind','Type','select',true,['photo','document','other']],['description','Description / context','textarea',false],['source_note','Who provided it or where it came from','text',false],['visibility','Visibility','select',false,['restricted','family','public']]],
    note:[['title','Research question or finding','text',true],['body','Details, source and uncertainty','textarea',true]]
  };
  const titles={person:'Add a person',event:'Add a life event',place:'Add a place',media:'Add archive item',note:'Add research note'};
  function openModal(type){
    modalType=type;$('#modal-title').textContent=titles[type];$('#modal-eyebrow').textContent=type==='person'?'PEOPLE / NEW RECORD':'COLLECTION / NEW RECORD';
    $('#modal-fields').innerHTML=fields[type].map(([name,label,kind,required,options])=>{
      let control='';
      if(kind==='textarea')control='<textarea name="'+name+'" '+(required?'required':'')+'></textarea>';
      else if(kind==='select')control='<select name="'+name+'">'+options.map(o=>'<option value="'+o+'">'+o[0].toUpperCase()+o.slice(1)+'</option>').join('')+'</select>';
      else if(kind==='person-select')control='<select name="'+name+'"><option value="">Not linked</option>'+data.people.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.full_name)+'</option>').join('')+'</select>';
      else if(kind==='checkbox')control='<label class="check-field"><input type="checkbox" name="'+name+'"> Mark as deceased</label>';
      else control='<input name="'+name+'" type="'+kind+'" '+(required?'required':'')+'>';
      return '<div class="field"><label>'+label+(required?' *':'')+'</label>'+control+'</div>';
    }).join('')+(type==='person'?'<div class="field"><label>Parents (optional)</label><select name="parent_ids" multiple size="3">'+data.people.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.full_name)+'</option>').join('')+'</select><span class="field-hint">Hold Ctrl / Command to select more than one parent.</span></div>':'')+'<div class="field"><span class="field-hint">New records are restricted by default. Public visibility should only be used for material approved for publication.</span></div>';
    $('#modal-backdrop').hidden=false;setTimeout(()=>$('#modal-fields input:not([type=checkbox]),#modal-fields textarea')?.focus(),50);
  }
  function closeModal(){$('#modal-backdrop').hidden=true;$('#record-form').reset();modalType=null;}
  async function saveRecord(type,record){
    const table={person:'people',event:'events',place:'places',media:'media',note:'notes'}[type];
    if(type==='person'){record.parent_ids=record.parent_ids||[];record.generation=record.generation||1;record.is_deceased=!!record.is_deceased;}
    if(mode==='cloud'){
      if(!user){toast('Sign in before adding family records.');return;}
      const payload={...record,created_by:user.id,visibility:record.visibility||'restricted'};
      const {error}=await supabase.from(table).insert(payload);
      if(error){console.error(error);toast('Could not save. Check your family access approval and database policies.');return;}
      await loadData();
    }else{
      record.id=id();record.created_at=new Date().toISOString();record.visibility=record.visibility||'restricted';
      data[table].push(record);persistLocal();renderAll();
    }
    closeModal();toast('Record saved.');
  }

  async function auth(kind){
    if(!supabase){toast('Connect Supabase to enable family sign-in.');return;}
    const email=prompt('Email address');if(!email)return;
    const password=prompt('Password (at least 8 characters)');if(!password)return;
    const result=kind==='signup'?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});
    if(result.error){toast(result.error.message);return;}
    if(kind==='signup')toast('Request received. A family administrator must approve access.');
    else toast('Signed in.');
  }

  function exportData(){
    const blob=new Blob([JSON.stringify({schema:'signalstone-family-archive-v1',exported_at:new Date().toISOString(),data},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='family-archive-backup.json';a.click();URL.revokeObjectURL(url);toast('Archive backup exported.');
  }
  async function importData(file){
    try{
      const parsed=JSON.parse(await file.text()),incoming=parsed.data;
      if(parsed.schema!=='signalstone-family-archive-v1'||!incoming)throw new Error('This is not a Family Archive backup.');
      if(!confirm('Import records into this workspace? Existing records will be kept.'))return;
      if(mode==='cloud'){toast('Import is available in local workspace mode for safety.');return;}
      for(const k of Object.keys(emptyData()))if(Array.isArray(incoming[k]))data[k].push(...incoming[k]);
      persistLocal();renderAll();toast('Archive imported.');
    }catch(e){toast(e.message||'Could not import this file.');}
  }

  document.addEventListener('click',e=>{
    const view=e.target.closest('[data-view]');if(view){e.preventDefault();go(view.dataset.view);return;}
    const action=e.target.closest('[data-action]');if(action){openModal(action.dataset.action.replace('add-',''));return;}
    const person=e.target.closest('[data-person]');if(person){const p=data.people.find(x=>x.id===person.dataset.person);if(p)showPerson(p);return;}
    const modeButton=e.target.closest('[data-tree-mode]');if(modeButton){treeMode=modeButton.dataset.treeMode;$$('[data-tree-mode]').forEach(b=>b.classList.toggle('selected',b===modeButton));renderTree();return;}
    const archiveButton=e.target.closest('[data-archive-filter]');if(archiveButton){archiveFilter=archiveButton.dataset.archiveFilter;$$('[data-archive-filter]').forEach(b=>b.classList.toggle('selected',b===archiveButton));renderArchive();return;}
  });
  function showPerson(p){
    const text=[p.full_name,p.birth_date?'Born: '+dateText(p.birth_date):'',p.death_date?'Died: '+dateText(p.death_date):'',p.birth_place?'Place: '+p.birth_place:'',p.biography||p.short_bio||'No biography added yet.'].filter(Boolean).join('\n\n');
    alert(text);
  }
  $('#record-form').addEventListener('submit',e=>{
    e.preventDefault();if(!modalType)return;
    const form=new FormData(e.currentTarget),record={};
    for(const [key,value] of form.entries()){if(key==='parent_ids'){record.parent_ids=[...(record.parent_ids||[]),value];}else record[key]=value;}
    if(modalType==='person')record.is_deceased=form.has('is_deceased');
    saveRecord(modalType,record);
  });
  $('#modal-close').addEventListener('click',closeModal);$('#modal-cancel').addEventListener('click',closeModal);
  $('#modal-backdrop').addEventListener('click',e=>{if(e.target===$('#modal-backdrop'))closeModal();});
  $('#mobile-menu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('#top-add').addEventListener('click',()=>openModal('person'));
  $('#people-search').addEventListener('input',renderPeople);$('#people-filter').addEventListener('change',renderPeople);
  $('#export-data').addEventListener('click',exportData);$('#import-data').addEventListener('change',e=>{if(e.target.files[0])importData(e.target.files[0]);e.target.value='';});
  $('#sign-in').addEventListener('click',()=>auth('signin'));$('#sign-up').addEventListener('click',()=>auth('signup'));
  $('#auth-actions').addEventListener('click',async e=>{if(e.target.id==='sign-in')auth('signin');if(e.target.id==='sign-up')auth('signup');if(e.target.id==='sign-out'){await supabase.auth.signOut();toast('Signed out.');}});
  $('#account-button').addEventListener('click',()=>go('settings'));
  $('#tree-fit').addEventListener('click',()=>{$('#tree-canvas').scrollTo({top:0,left:0,behavior:'smooth'});});
  init();
})();