import type {DeskProps} from './main'

export function Catalogue({data,save,busy}:DeskProps){
  return <>{data.products.length===0&&<p>Your catalogue is empty.</p>}
    {data.products.map(product=><details key={product.id}>
      <summary>{product.name} · PKR {Number(product.price).toLocaleString('en-PK')}{product.archived?' · Archived':''}</summary>
      <form onSubmit={async e=>{
        e.preventDefault()
        const fields=new FormData(e.currentTarget)
        const edits={name:String(fields.get('name')).trim(), price:Number(fields.get('price')), archived:fields.has('archived')}
        await save('products/'+product.id,edits,{...data,products:data.products.map(p=>p.id===product.id?{...p,...edits}:p)},'PATCH')
      }}>
        <label>Product name<input name="name" defaultValue={product.name} required maxLength={120}/></label>
        <label>Price in PKR<input name="price" type="number" min="0" max="9999999999.99" step=".01" defaultValue={product.price} required/></label>
        <label><input type="checkbox" name="archived" defaultChecked={product.archived}/> Archive product</label>
        <button disabled={busy}>Save changes</button>
      </form>
    </details>)}</>
}
