import os
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

app = FastAPI(title="SellPilot AI", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Status = Literal["New", "Confirmed", "Processing", "Dispatched", "Delivered", "Cancelled", "Returned"]


class Named(BaseModel):
    name: Name


class Product(Named):
    price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class Customer(Named):
    phone: str = Field(default="", max_length=40)


class Item(BaseModel):
    product_id: UUID
    quantity: int = Field(ge=1, le=999, strict=True)


class Order(BaseModel):
    customer_id: UUID
    items: list[Item] = Field(min_length=1, max_length=50)


class OrderStatus(BaseModel):
    status: Status


class Payment(BaseModel):
    payment_status: Literal["Unrecorded", "Unpaid", "Partially paid", "Paid", "Refunded"]


class CatalogueEdit(Product):
    archived: bool


async def database(credentials: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        raise HTTPException(503, "Workspace database is not configured")
    # PostgREST verifies the caller JWT and applies RLS to every query.
    async with httpx.AsyncClient(
        base_url=url.rstrip("/") + "/rest/v1/",
        headers={"apikey": key, "Authorization": f"Bearer {credentials.credentials}"},
    ) as client:
        yield client


DB = Annotated[httpx.AsyncClient, Depends(database)]


async def query(db, method, path, **kwargs):
    try:
        response = await db.request(method, path, **kwargs)
    except httpx.RequestError:
        raise HTTPException(503, "Database unavailable")
    if response.is_error:
        if response.status_code in (401, 403):
            raise HTTPException(response.status_code, "Workspace access denied")
        if response.status_code >= 500:
            raise HTTPException(503, "Database unavailable")
        raise HTTPException(400, "The record could not be saved or retrieved")
    return response.json() if response.content else None


async def shop(db):
    rows = await query(db, "GET", "businesses", params={"select": "id,name"})
    return rows[0] if rows else None


async def shop_id(db):
    business = await shop(db)
    if not business:
        raise HTTPException(409, "Create a business first")
    return business["id"]


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/api/business")
async def create_business(data: Named, db: DB):
    return await query(db, "POST", "businesses", json=data.model_dump())


@app.get("/api/workspace")
async def workspace(db: DB):
    business = await shop(db)
    tables = {"products": "name,id", "customers": "name,id", "orders": "created_at.desc,id",
              "enquiries": "created_at.desc,id", "reminders": "due_at,id",
              "order_history": "recorded_at.desc,id", "order_items": "order_id,product_id"}
    result = {"business": business, **{table: [] for table in tables}}
    if business:
        for table, sort in tables.items():
            # Follow the server's actual page length, including smaller configured page limits.
            while True:
                page = await query(db, "GET", table, params={
                    "business_id": f"eq.{business['id']}", "order": sort, "limit": "500",
                    "offset": len(result[table]),
                })
                if not page:
                    break
                result[table].extend(page)
    return result


@app.post("/api/products")
async def create_product(data: Product, db: DB):
    return await query(db, "POST", "products", json={
        **data.model_dump(mode="json"), "business_id": await shop_id(db),
    })


@app.post("/api/customers")
async def create_customer(data: Customer, db: DB):
    return await query(db, "POST", "customers", json={
        **data.model_dump(), "business_id": await shop_id(db),
    })


@app.post("/api/orders")
async def create_order(data: Order, db: DB):
    return await query(db, "POST", "rpc/record_order", json={
        "shop": await shop_id(db), "buyer": str(data.customer_id),
        "items": [line.model_dump(mode="json") for line in data.items],
    })


@app.patch("/api/orders/{order_id}")
async def change_status(order_id: UUID, data: OrderStatus, db: DB):
    rows = await query(db, "PATCH", "orders", params={
        "business_id": f"eq.{await shop_id(db)}", "id": f"eq.{order_id}",
    }, json=data.model_dump(), headers={"Prefer": "return=representation"})
    if not rows:
        raise HTTPException(404, "Order unavailable")
    return rows[0]


class Enquiry(BaseModel):
    customer_id: UUID
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Reminder(BaseModel):
    customer_id: UUID
    title: Name
    due_at: AwareDatetime


class Review(BaseModel):
    reply: str = Field(max_length=2000)
    review: Literal["Approved", "Rejected"]


class Completion(BaseModel):
    completed: bool


@app.post("/api/enquiries")
async def create_enquiry(data: Enquiry, db: DB):
    return await query(db, "POST", "enquiries", json={
        **data.model_dump(mode="json"), "business_id": await shop_id(db),
    })


@app.post("/api/reminders")
async def create_reminder(data: Reminder, db: DB):
    return await query(db, "POST", "reminders", json={
        **data.model_dump(mode="json"), "business_id": await shop_id(db),
    })


async def change_record(db, table, row_id, fields, **filters):
    rows = await query(db, "PATCH", table, params={
        "business_id": f"eq.{await shop_id(db)}", "id": f"eq.{row_id}", **filters,
    }, json=fields, headers={"Prefer": "return=representation"})
    if not rows:
        raise HTTPException(409, "Record unavailable or already changed")
    return rows[0]


@app.patch("/api/enquiries/{row_id}")
async def review_enquiry(row_id: UUID, data: Review, db: DB):
    return await change_record(db, "enquiries", row_id, data.model_dump(), review="eq.Open")


@app.patch("/api/reminders/{row_id}")
async def complete_reminder(row_id: UUID, data: Completion, db: DB):
    return await change_record(db, "reminders", row_id, data.model_dump())


@app.patch("/api/products/{row_id}")
async def edit_product(row_id: UUID, data: CatalogueEdit, db: DB):
    return await change_record(db, "products", row_id, data.model_dump(mode="json"))


@app.patch("/api/orders/{row_id}/payment")
async def record_payment(row_id: UUID, data: Payment, db: DB):
    return await change_record(db, "orders", row_id, data.model_dump())
