import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('owner isolation, atomic order capture and historical prices', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
      grant usage on schema auth to authenticated;
    `)
    await db.exec(await readFile(new URL('./migrations/001_seller_workspace.sql', import.meta.url),'utf8'))
    await db.exec(await readFile(new URL('./migrations/002_seller_followups.sql', import.meta.url),'utf8'))
    await db.exec(await readFile(new URL('./migrations/003_payment_history.sql', import.meta.url),'utf8'))
    const [owner, other, shop, buyer, product] = Array.from({length:5},()=>crypto.randomUUID())
    await db.query('insert into auth.users values ($1),($2)',[owner,other])
    await db.exec('set role authenticated')
    const login = id => db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
    await login(owner)
    const created = await db.query("insert into businesses(name) values ('Shop') returning id")
    const business = created.rows[0].id
    const customers = await db.query("insert into customers(business_id,name) values ($1,'Buyer') returning id",[business])
    const products = await db.query("insert into products(business_id,name,price) values ($1,'Kurta',25.15) returning id",[business])
    const lines = [{product_id:products.rows[0].id,quantity:3}]
    const record = (items, tenant=business, customer=customers.rows[0].id) =>
      db.query('select record_order($1,$2,$3)',[tenant,customer,JSON.stringify(items)])
    await record(lines)
    await db.query("update orders set payment_status='Paid'")
    await db.query("update orders set payment_status='Paid'")
    assert.equal((await db.query('select id from order_history')).rows.length,2)
    await assert.rejects(db.query("update order_history set status='Returned'"))
    await db.query('update products set price=30 where id=$1',[lines[0].product_id])
    assert.equal((await db.query('select total from orders')).rows[0].total,'75.45')
    assert.equal((await db.query('select unit_price from order_items')).rows[0].unit_price,'25.15')
    await assert.rejects(record([...lines,{product_id:product,quantity:1}]))
    assert.equal((await db.query('select id from orders')).rows.length,1)
    const linked=[business,customers.rows[0].id]
    await db.query("insert into enquiries(business_id,customer_id,message) values ($1,$2,'Price?')",linked)
    await db.query("insert into reminders(business_id,customer_id,title,due_at) values ($1,$2,'Check stock',now())",linked)
    await assert.rejects(db.query("update enquiries set review='Approved'"))
    await db.query("update enquiries set review='Approved',reply='PKR 30'")
    await db.query("update reminders set completed=true")
    await login(other)
    for (const table of ['businesses','customers','products','order_items','orders','enquiries','reminders','order_history']){
      assert.equal((await db.query('select * from '+table)).rows.length,0)
    }
    await assert.rejects(record(lines))
    await assert.rejects(record(lines,shop,buyer))
    await assert.rejects(db.query("insert into customers(business_id,name) values ($1,'Foreign')",[business]))
  } finally {
    await db.close()
  }
})
