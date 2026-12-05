import json
import unittest
from uuid import uuid4

import httpx

from backend.app.main import app, database


class WorkspaceAPI(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.api = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://api")
        self.addAsyncCleanup(self.api.aclose)
        self.addCleanup(app.dependency_overrides.clear)

    async def test_public_health_and_private_workspace(self):
        self.assertEqual((await self.api.get("/health")).json(), {"status": "ok"})
        self.assertIn((await self.api.get("/api/workspace")).status_code, (401, 403))

    async def test_order_uses_authenticated_business(self):
        owner, buyer, product = [str(uuid4()) for _ in range(3)]
        items = [{"product_id": product, "quantity": 2}]

        def postgrest(request):
            if request.url.path == "/businesses":
                return httpx.Response(200, json=[{"id": owner, "name": "Test shop"}])
            self.assertEqual(request.url.path, "/rpc/record_order")
            self.assertEqual(json.loads(request.content), {"shop": owner, "buyer": buyer, "items": items})
            return httpx.Response(200, json="created")

        db = httpx.AsyncClient(transport=httpx.MockTransport(postgrest), base_url="http://database")
        self.addAsyncCleanup(db.aclose)
        app.dependency_overrides[database] = lambda: db
        payload = {"customer_id": buyer, "items": items, "business_id": str(uuid4())}
        self.assertEqual((await self.api.post("/api/orders", json=payload)).json(), "created")
        items[0]["quantity"] = 0
        self.assertEqual((await self.api.post("/api/orders", json=payload)).status_code, 422)
