# SellPilot AI

A seller workspace for small Pakistani clothing shops. This first implementation covers account access, business setup, a product catalogue, customer entry, multi-item orders, order status and a dashboard. Recorded order value excludes returned and cancelled orders and reflects the orders entered by the seller.

## Try the sample shop

Use Node.js 22.12+ and npm. From the project root:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite and choose **Explore sample shop**. Sample changes are held in memory until you refresh or leave the shop.

## Connect a private development workspace

1. In a development Supabase project, enable email/password authentication. Apply each SQL file in `database/migrations` once in numeric order using the SQL editor. Configure the Auth site URL for your frontend.
2. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`. Fill in the same project URL and publishable key in each. Keep the service-role key out of both files. Set the backend origin to the exact frontend origin.
3. From the project root, run the API with Python 3.12:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --env-file backend/.env
```

4. Start or restart Vite. Register, confirm your email if required, and create a shop. Add a product and customer, record an order, then update its status from the register. API documentation is available at `http://127.0.0.1:8000/docs`.

Each account owns one shop. FastAPI forwards the caller's access token. PostgreSQL row-level security and business-scoped foreign keys enforce isolation. The order function validates ownership and saves line prices and totals in one transaction.

## Checks

Run `npm run build` from `frontend`. From `database`, run `npm ci` then `node --test workspace.test.mjs`. The database test applies the migration to embedded PostgreSQL with a local Supabase Auth fixture.

The full product roadmap is in `plan.txt`. Sellers can edit and archive products, track payment status, and inspect the recorded items and status changes for an order. The Cloudflare inbox uses Workers AI to classify an enquiry and composes a reviewable English or Roman Urdu draft from catalogue facts. The template and manual reply options also work offline in the sample shop. Follow-ups appear on the dashboard until completed.

## Branches and delivery

Branch from an up-to-date `main` into `feat/<topic>`, `fix/<topic>`, or `ci/<topic>`. Open a pull request into `main`. Squash-merge once Frontend, API, Database and API container pass. Revert a bad change with a pull request.

CI builds the frontend and records a sample order in mobile Chromium, tests API authentication and order validation, runs PostgreSQL isolation and transaction tests, then starts the API container and checks its health. Pull requests use sample data.

Passing changes on `main` publish the sample shop to [GitHub Pages](https://taha-saleem-43.github.io/Sellpoint.ai/) and a full-stack image to `ghcr.io/taha-saleem-43/sellpoint.ai/api:<full-commit-sha>`.

The authenticated deployment uses Cloudflare Workers with static assets and the FastAPI application. Use a clean checkout on Linux, run `npm ci --prefix frontend`, `npm run build --prefix frontend`, then `uv run --locked pywrangler deploy` from the repository root. Set the deployed origin as the Supabase Auth site URL. The Worker reads its public Supabase settings from `wrangler.jsonc` and scopes database operations to the signed-in seller. It uses the account’s Workers AI binding for draft suggestions.
