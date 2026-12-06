import { useState, type FormEvent } from 'react'
import type { Workspace } from './main'

export type Enquiry = {id:string; customer_id:string; message:string; reply:string; review:string}
export type Reminder = {id:string; customer_id:string; title:string; due_at:string; completed:boolean}

type Props = {
  tab:string
  data:Workspace
  busy:boolean
  generate?:(enquiry:string,product:string,language:string)=>Promise<string>
  save:(path:string,body:Record<string,unknown>,updated:Workspace,method?:string)=>Promise<boolean>
}

function ReplyEditor({data,busy,save,enquiry,generate}:{enquiry:Enquiry} & Omit<Props,'tab'>){
  const [reply,setReply]=useState('')
  const [productId,setProduct]=useState('')
  const [language,setLanguage]=useState('English')
  const [generating,setGenerating]=useState(false)
  const [notice,setNotice]=useState('')
  const product=data.products.find(p=>p.id===productId && !p.archived)
  function draft(){
    if(!product) return
    const price=Number(product.price).toLocaleString('en-PK')
    setReply(language==='English'
      ? product.name+' is listed at PKR '+price+'. I’ll confirm availability and any other details for you.'
      : product.name+' ki qeemat PKR '+price+' hai. Availability aur baqi tafseel main confirm karoon ga.')
  }
  function review(status:string){
    const body={review:status,reply:reply.trim()}
    void save('enquiries/'+enquiry.id,body,{...data,enquiries:data.enquiries.map(e=>e.id===enquiry.id?{...e,...body}:e)},'PATCH')
  }
  return <div className="reply"><div className="pair"><label>Catalogue product<select value={productId} onChange={e=>setProduct(e.target.value)}>
    <option value="">Choose a product</option>{data.products.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
  </select></label><label>Language<select value={language} onChange={e=>setLanguage(e.target.value)}>
    <option>English</option><option>Roman Urdu</option></select></label></div>
    {generate&&<button disabled={!product||busy||generating} onClick={async()=>{
      if(!product) return
      setGenerating(true);setNotice('')
      try{setReply(await generate(enquiry.id,product.id,language))}
      catch{setNotice('AI drafting is unavailable. Use the catalogue template or write a reply.')}
      finally{setGenerating(false)}
    }}>{generating?'Preparing draft…':'Draft with AI'}</button>}
    {notice&&<p role="status">{notice}</p>}
    <button disabled={!product||busy||generating} onClick={draft} className="quiet">Use catalogue template</button>
    <label>Reply for review<textarea maxLength={2000} value={reply} onChange={e=>setReply(e.target.value)}/></label>
    <div><button disabled={!reply.trim()||busy} onClick={()=>review('Approved')}>Approve reply</button>{' '}
    <button disabled={busy} className="quiet" onClick={()=>review('Rejected')}>Reject</button></div></div>
}

export function Followups({data,busy,save,tab,generate}:Props){
  const inbox=tab==='Inbox'
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=event.currentTarget, fields=new FormData(form)
    const customer_id=String(fields.get('customer')), id=crypto.randomUUID()
    let saved
    if(inbox){
      const body={customer_id,message:String(fields.get('text')).trim()}
      saved=await save('enquiries',body,{...data,enquiries:[{...body,id,reply:'',review:'Open'},...data.enquiries]})
    } else {
      const body={customer_id,title:String(fields.get('text')).trim(),due_at:new Date(String(fields.get('due'))).toISOString()}
      saved=await save('reminders',body,{...data,reminders:[...data.reminders,{...body,id,completed:false}]})
    }
    if(saved) form.reset()
  }
  const name=(id:string)=>data.customers.find(c=>c.id===id)?.name
  const reminders=[...data.reminders].sort((a,b)=>Number(a.completed)-Number(b.completed)||a.due_at.localeCompare(b.due_at))
  return <>{tab!=='Overview'&&<article><h2>{inbox?'Record a simulated enquiry':'Schedule a follow-up'}</h2>
    {inbox&&<p>Replies stay in this simulated inbox. WhatsApp is disconnected.</p>}
    {data.customers.length?<form onSubmit={create}><label>Customer<select name="customer">{data.customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>{inbox?'Customer message':'Reason'}<textarea name="text" required maxLength={inbox?2000:120}/></label>
    {!inbox&&<label>Due time (local)<input type="datetime-local" name="due" required/></label>}
    <button disabled={busy}>{inbox?'Save enquiry':'Save reminder'}</button></form>:<p>Add a customer to get started.</p>}</article>}
    {inbox?(data.enquiries.length?data.enquiries.map(e=><article key={e.id}><small>{e.review}</small><h2>{name(e.customer_id)}</h2>
    <p>{e.message}</p>{e.review==='Open'?<ReplyEditor {...{data,save,busy,enquiry:e,generate}}/>:<p>{e.reply}</p>}</article>):<p>No simulated enquiries yet.</p>):
    <article><h2>{tab==='Overview'?'Upcoming follow-ups':'Follow-up list'}</h2>
    {(tab==='Overview'?reminders.filter(r=>!r.completed).slice(0,5):reminders).map(r=><div key={r.id} className="row"><div><strong>{r.title}</strong>
    <small>{name(r.customer_id)} · {new Date(r.due_at).toLocaleString()}</small></div>
    {r.completed?<small>Completed</small>:<button disabled={busy} onClick={()=>void save('reminders/'+r.id,{completed:true},{...data,reminders:data.reminders.map(item=>item.id===r.id?{...item,completed:true}:item)},'PATCH')}>Complete</button>}</div>)}
    {!reminders.some(r=>tab!=='Overview'||!r.completed)&&<p>No follow-ups scheduled.</p>}</article>}</>
}
