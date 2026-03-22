# Dairy Management System (React + FastAPI)

A lightweight dairy management app for tracking customer-wise morning/evening milk collections, calculating amounts using per-customer rates, and generating 7-day receipts.

## 🚀 Build Your App (100% FREE!)

**Want to convert this into a mobile + desktop app with ZERO COST?**

👉 **[FREE_QUICK_START.md](FREE_QUICK_START.md)** - Launch in 30 minutes!

Or read the complete guides:
- **[FREE_APP_GUIDE.md](FREE_APP_GUIDE.md)** - Complete free development & distribution
- **[FREE_LAUNCH_CHECKLIST.md](FREE_LAUNCH_CHECKLIST.md)** - Step-by-step checklist
- **[TRADITIONAL_VS_FREE.md](TRADITIONAL_VS_FREE.md)** - Compare costs & approaches

---

## Stack
- Frontend: React (Vite + TypeScript), React Query, Axios, Zustand (for future UI state), date-fns
- Backend: FastAPI, SQLModel, SQLite

## Quick Start

### Backend
1. Create/activate a virtual environment.
2. Install deps:
   ```bash
   pip install -r backend/requirements.txt
   ```
3. Run the API (defaults to http://localhost:8000):
   ```bash
   uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
   ```

### Frontend
1. Install deps (from `frontend`):
   ```bash
   npm install
   ```
2. Start Vite dev server:
   ```bash
   npm run dev
   ```
3. Set API URL if needed: create `frontend/.env` with `VITE_API_URL=http://localhost:8000`.

## Key Features
- Customer onboarding with name/code/contact and rate per liter.
- Daily shift entries (morning/evening) with liters, FAT, SNF; auto-amount from rate.
- Shift report table for the selected date and session.
- Rolling 7-day receipt per customer with totals.

## API Endpoints (brief)
- `GET /health` — service check.
- `GET /customers`, `POST /customers`
- `GET /entries?date=YYYY-MM-DD&session=morning|evening`, `POST /entries`
- `GET /reports/week?customer_id=1&end_date=YYYY-MM-DD`

## Notes
- SQLite file is `backend/dairy.db` (created on first run).
- CORS is open for local dev; tighten for production.
