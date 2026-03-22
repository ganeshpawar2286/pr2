# Shared API Layer

This folder contains shared code used across all platforms:
- **Web** (React + Vite)
- **Mobile** (React Native)
- **Desktop** (Electron)

## Files

- `types.ts` - TypeScript interfaces for all API models
- `api-endpoints.md` - Documentation of all backend endpoints

## Usage

### In Web App (frontend/)
```typescript
import type { Customer, EntryOut } from '../shared/types'
```

### In Mobile App (mobile/)
```typescript
import type { Customer, EntryOut } from '../shared/types'
```

### In Desktop App (desktop/)
```typescript
import type { Customer, EntryOut } from '../shared/types'
```

## Backend API Endpoints

All platforms communicate with the same FastAPI backend at `http://your-server:8000`

### Health Check
- `GET /health` - Check backend status

### Customers
- `GET /customers` - List all customers
- `POST /customers` - Create new customer

### Entries
- `GET /entries?date=YYYY-MM-DD&session=morning|evening` - List entries
- `POST /entries` - Create new entry

### Reports
- `GET /reports/week?customer_id=X&end_date=YYYY-MM-DD` - Get 7-day report

### Rate Chart
- `GET /rate-chart` - List all rates
- `POST /rate-chart` - Create new rate
- `DELETE /rate-chart/{id}` - Delete rate
