import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient, type Session } from '@supabase/supabase-js'
import './style.css'
import {Catalogue} from './Catalogue'
import {Followups, type Enquiry, type Reminder} from './Followups'

type Business = {id:string; name:string}
type Product = Business & { price:number; archived:boolean }
type Customer = Business & { phone:string }
type Order = {id:string; customer_id:string; status:string; payment_status:string; total:number; created_at:string}
type History = {id:string;order_id:string;status:string;payment_status:string;recorded_at:string}
type Line = {order_id:string;product_id:string;product_name:string;unit_price:number;quantity:number}
export type Workspace = { business:Business|null; products:Product[]; customers:Customer[]; orders:Order[]; enquiries:Enquiry[]; reminders:Reminder[]; order_history:History[]; order_items:Line[] }
export type DeskProps = {data:Workspace; busy:boolean; save:(path:string,body:Record<string,unknown>,updated:Workspace,method?:string)=>Promise<boolean>}
const empty:Workspace = {business:null, products:[], customers:[], orders:[], enquiries:[], reminders:[], order_history:[], order_items:[]}
const env = import.meta.env
const hosted = (window as Window & {sellPilotConfig?:{url:string;key:string}}).sellPilotConfig
const authUrl = hosted?.url || env.VITE_SUPABASE_URL
const authKey = hosted?.key || env.VITE_SUPABASE_PUBLISHABLE_KEY
const auth = authUrl && authKey ? createClient(authUrl, authKey) : null
const apiUrl = hosted ? window.location.origin : env.VITE_API_URL || 'http://127.0.0.1:8000'
const statuses = ['New','Confirmed','Processing','Dispatched','Delivered','Cancelled','Returned']
const money = (amount:number) => new Intl.NumberFormat('en-PK',{style:'currency',currency:'PKR',maximumFractionDigits:2}).format(amount)
const sample:Workspace = {
  enquiries:[{id:'sample-enquiry',customer_id:'buyer',message:'How much is the embroidered lawn kurta?',review:'Open',reply:''}],
  reminders:[],
  business:{id:'sample',name:'Marigold Studio'},
  products:[{id:'kurta',name:'Embroidered lawn kurta',price:3450,archived:false}],
  customers:[{id:'buyer',name:'Sample customer',phone:''}],
  orders:[{id:'sample-order',customer_id:'buyer',status:'Confirmed',payment_status:'Unpaid',total:3450,created_at:new Date().toISOString()}],
  order_history:[{id:'sample-event',order_id:'sample-order',status:'Confirmed',payment_status:'Unpaid',recorded_at:new Date().toISOString()}],
  order_items:[{order_id:'sample-order',product_id:'kurta',product_name:'Embroidered lawn kurta',quantity:1,unit_price:3450}],
}

function App(){
  const [demo,setDemo] = useState(false)
  const [session,setSession] = useState<Session|null>(null)
  const [register,setRegister] = useState(false)
  const [message,setMessage] = useState('')
  useEffect(()=>{
    const sub = auth?.auth.onAuthStateChange((_,current)=>setSession(current))
    return ()=>sub?.data.subscription.unsubscribe()
  },[])
  async function login(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!auth) return
    const form = new FormData(event.currentTarget)
    const credentials = {email:String(form.get('email')),password:String(form.get('password'))}
    try {
      const submitter=(event.nativeEvent as SubmitEvent).submitter
      if(submitter instanceof HTMLButtonElement && submitter.value==='link'){
        const {error}=await auth.auth.signInWithOtp({email:credentials.email,options:{emailRedirectTo:window.location.origin}})
        setMessage(error?.message ?? 'Check your inbox for your sign-in link.')
        return
      }
      const {error} = register ? await auth.auth.signUp(credentials) : await auth.auth.signInWithPassword(credentials)
      setMessage(error?.message ?? (register ? 'Check your email to confirm your account.' : ''))
    } catch { setMessage('Could not reach the sign-in service.') }
  }
  if(demo || session) return <Desk key={demo?'demo':session?.user.id} demo={demo} token={session?.access_token} exit={async ()=>{
    if(demo) setDemo(false)
    else if(auth){const {error}=await auth.auth.signOut(); if(error) throw error}
  }}/>
  return <main className="landing"><div className="brand">SellPilot <small>AI</small></div>
    <section className="intro"><div><p className="eyebrow">Seller workspace</p><h1>Your shop,<br/>in order.</h1>
    <p>Keep your catalogue, customers and orders together. Built for small clothing sellers in Pakistan.</p>
    <button onClick={()=>setDemo(true)}>Explore sample shop →</button></div>
    <article><h2>{register?'Create an account':'Welcome back'}</h2>
    {auth ? <form onSubmit={login}><label>Email<input name="email" type="email" required/></label>
    <label>Password<input name="password" type="password" required autoComplete={register?'new-password':'current-password'}/></label>
    <button>{register?'Register':'Sign in'}</button>
    <button type="submit" className="quiet" value="link" formNoValidate>Email me a sign-in link</button>
    <button className="quiet" type="button" onClick={()=>{setRegister(!register);setMessage('')}}>{register?'Use an existing account':'Create an account'}</button></form>
    : <p>Explore the sample shop to try recording an order. Account access requires a configured Supabase project.</p>}
    <p role="status">{message}</p></article></section></main>
}

function Desk({demo,token,exit}:{demo:boolean;token?:string;exit:()=>Promise<void>}){
  const [data,setData] = useState<Workspace>(demo?sample:empty)
  const [tab,setTab] = useState('Overview')
  const [busy,setBusy] = useState(false)
  const [ready,setReady] = useState(demo)
  const [error,setError] = useState('')
  const [revision,setRevision] = useState(0)
  const [lines,setLines] = useState(1)
  async function request(path:string,method='GET',body?:unknown){
    const response = await fetch(apiUrl+'/api/'+path,{
      method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),
    })
    if(!response.ok) throw Error('Request failed ('+response.status+'). Check your connection and entered details.')
    return response.json()
  }
  useEffect(()=>{
    if(demo) return
    let active=true
    request('workspace').then(value=>{if(active){setData(value);setReady(true);setError('')}})
      .catch(err=>{if(active)setError(err.message)})
    return ()=>{active=false}
  },[demo,token,revision])
  async function save(path:string,body:Record<string,unknown>,updated:Workspace,method='POST'){
    setBusy(true);setError('')
    try {
      if(demo) setData(updated)
      else {await request(path,method,body);setReady(false);setRevision(n=>n+1)}
      return true
    } catch(err){setError(String(err));return false}
    finally {setBusy(false)}
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=event.currentTarget, values=new FormData(form)
    const name=String(values.get('name')??'').trim(), id=crypto.randomUUID()
    let ok=false
    if(!data.business) ok=await save('business',{name},{...data,business:{id,name}})
    else if(tab==='Products'){
      const price=Number(values.get('price'))
      ok=await save('products',{name,price},{...data,products:[...data.products,{id,name,price,archived:false}]})
    } else if(tab==='Customers'){
      const phone=String(values.get('phone')??'')
      ok=await save('customers',{name,phone},{...data,customers:[...data.customers,{id,name,phone}]})
    } else {
      const quantities=values.getAll('qty')
      const items=values.getAll('product').map((p,i)=>({product_id:String(p),quantity:Number(quantities[i])}))
      if(new Set(items.map(i=>i.product_id)).size!==items.length){setError('Choose each product once and adjust its quantity.');return}
      const customer_id=String(values.get('customer'))
      const total=items.reduce((sum,line)=>sum+Math.round(data.products.find(p=>p.id===line.product_id)!.price*100)*line.quantity,0)/100
      const created_at=new Date().toISOString()
      const order={id,customer_id,status:'New',payment_status:'Unrecorded',created_at,total}
      const snapshots=items.map(item=>{
        const product=data.products.find(p=>p.id===item.product_id)!
        return {...item,order_id:id,product_name:product.name,unit_price:product.price}
      })
      ok=await save('orders',{customer_id,items},{...data,orders:[order,...data.orders],order_items:[...data.order_items,...snapshots],
        order_history:[{...order,id:crypto.randomUUID(),order_id:id,recorded_at:created_at},...data.order_history]})
    }
    if(ok){form.reset();setLines(1)}
  }
  const products=data.products.filter(p=>!p.archived)
  const orders=data.orders
  function changeOrder(order:Order,field:'status'|'payment_status',value:string){
    const updated={...order,[field]:value}
    void save('orders/'+order.id+(field==='payment_status'?'/payment':''),{[field]:value},{...data,
      orders:orders.map(row=>row.id===order.id?updated:row),
      order_history:[{...updated,id:crypto.randomUUID(),order_id:order.id,recorded_at:new Date().toISOString()},...data.order_history]},'PATCH')
  }
  const orderList=(rows:Order[])=>rows.length ? rows.map(o=><div className="row" key={o.id}><div><strong>{data.customers.find(c=>c.id===o.customer_id)?.name}</strong><small>{new Date(o.created_at).toLocaleDateString()} · {o.id.slice(0,8)}</small></div><b>{money(o.total)}</b>
    <select aria-label={'Status for order '+o.id} value={o.status} disabled={busy} onChange={e=>{
      changeOrder(o,'status',e.target.value)
    }}>{statuses.map(s=><option key={s}>{s}</option>)}</select>
    <label>Payment<select value={o.payment_status} disabled={busy} onChange={e=>changeOrder(o,'payment_status',e.target.value)}>
      {['Unrecorded','Unpaid','Partially paid','Paid','Refunded'].map(s=><option key={s}>{s}</option>)}</select></label>
    <details><summary>Items and history</summary>
      {data.order_items.filter(item=>item.order_id===o.id).map(item=><p key={item.product_id}>{item.quantity} × {item.product_name} · {money(item.unit_price)} each</p>)}
      {data.order_history.filter(event=>event.order_id===o.id).map(event=><p key={event.id}>{new Date(event.recorded_at).toLocaleString()} · {event.status} · {event.payment_status}</p>)}
    </details></div>) : <p>No recorded orders yet.</p>
  return <div className="shell"><aside><div className="brand">SellPilot <small>AI</small></div>
    <nav>{['Overview','Products','Customers','Orders','Inbox','Follow-ups'].map(t=><button key={t} aria-current={t===tab?'page':undefined} onClick={()=>{setTab(t);setLines(1)}}>{t}</button>)}</nav>
    <button className="exit" onClick={()=>exit().catch(e=>setError(e.message))}>{demo?'Leave sample shop':'Sign out'}</button></aside>
    <main className="work"><header><span>{data.business?.name || 'Seller workspace'}</span>{demo&&<small>Sample shop · Changes last this visit</small>}</header>
    {error&&<p role="alert">{error} {!ready&&<button onClick={()=>setRevision(n=>n+1)}>Retry</button>}</p>}
    {!ready?<p>Loading workspace…</p>:!data.business?<article><h1>Create your shop</h1><form onSubmit={submit}><label>Business name<input name="name" required maxLength={120}/></label><button disabled={busy}>Create workspace</button></form></article>:<>
    <h1>{tab}</h1>{tab==='Overview'?<><section className="stats">{[
      ['Recorded order value',money(orders.filter(o=>!['Cancelled','Returned'].includes(o.status)).reduce((a,o)=>a+Number(o.total),0))],
      ['Open orders',orders.filter(o=>!['Cancelled','Returned','Delivered'].includes(o.status)).length],
      ['Customers',data.customers.length]
    ].map(([label,value])=><article key={label}><small>{label}</small><h2>{value}</h2></article>)}</section>
    <article><h2>Recent orders</h2>{orderList(orders.slice(0,5))}</article><Followups {...{data,busy,save,tab}}/></>:
    tab==='Inbox'||tab==='Follow-ups'?<Followups key={tab} {...{data,busy,save,tab}} generate={demo?undefined:async(enquiry_id,product_id,language)=>
      (await request('ai/draft-reply','POST',{enquiry_id,product_id,language})).reply}/>:<>
    <article><h2>{tab==='Orders'?'Record an order':tab==='Products'?'Add a product':'Add a customer'}</h2>
    <form key={tab} onSubmit={submit}>{tab==='Orders'?<>
      <label>Customer<select name="customer" required>{data.customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {Array.from({length:lines},(_,i)=><div className="pair" key={i}><label>Product<select name="product" required>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Quantity<input type="number" name="qty" min="1" max="999" defaultValue="1" required/></label></div>)}
      {lines<Math.min(50,products.length)&&<button type="button" className="quiet" onClick={()=>setLines(n=>n+1)}>Add another product</button>}
      {lines>1&&<button type="button" className="quiet" onClick={()=>setLines(n=>n-1)}>Remove last line</button>}
      {(!products.length||!data.customers.length)&&<p>Add a product and a customer before recording an order.</p>}
    </>:<><label>Name<input name="name" required maxLength={120} pattern=".*\S.*"/></label>
    {tab==='Products'?<label>Price in PKR<input name="price" type="number" min="0" max="9999999999.99" step=".01" required/></label>:<label>Phone (optional)<input type="tel" name="phone" maxLength={40}/></label>}</>}
    <button disabled={busy||(tab==='Orders'&&(!products.length||!data.customers.length))}>Save {tab==='Orders'?'order':tab==='Products'?'product':'customer'}</button></form></article>
    <article><h2>{tab==='Orders'?'Order register':tab==='Products'?'Catalogue':'Customer list'}</h2>
    {tab==='Orders'?orderList(orders):tab==='Products'?<Catalogue {...{data,busy,save}}/>:
    (data.customers.length?data.customers.map(c=><div className="row" key={c.id}><strong>{c.name}</strong><span>{c.phone}</span></div>):<p>No customers yet.</p>)}</article></>}</>}</main></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
