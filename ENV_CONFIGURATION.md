# Environment Configuration

This file documents environment variables needed for each platform.

## Backend (.env)

```bash
# database
DATABASE_URL=sqlite:///./dairy.db

# server
API_HOST=0.0.0.0
API_PORT=8000

# environment
ENVIRONMENT=development  # or production
DEBUG=true              # false in production

# cors (for web/mobile/desktop access)
ALLOWED_ORIGINS=*

# logging
LOG_LEVEL=INFO
```

## Web Frontend (.env.local)

```bash
VITE_API_URL=http://localhost:8000
```

**Production:**
```bash
VITE_API_URL=https://api.your-domain.com
```

## Mobile App (.env)

```bash
REACT_APP_API_URL=http://localhost:8000
REACT_APP_ENV=development
```

**Production:**
```bash
REACT_APP_API_URL=https://api.your-domain.com
REACT_APP_ENV=production
```

## Desktop App (.env)

```bash
VITE_REACT_APP_API_URL=http://localhost:8000
VITE_REACT_APP_ENV=development
```

**Production:**
```bash
VITE_REACT_APP_API_URL=https://api.your-domain.com
VITE_REACT_APP_ENV=production
```

---

## Development Setup

### 1. Backend Local Development
```bash
cd backend
cp .env.example .env
# Backend will use: http://localhost:8000
# Database: ./dairy.db (local SQLite)
python -m uvicorn main:app --reload --port 8000
```

### 2. Web Frontend Local Development
```bash
cd frontend
cp .env.example .env.local
# Points to: http://localhost:8000
npm run dev
```

### 3. Mobile Local Development
```bash
cd mobile
cp .env.example .env
# Points to: http://localhost:8000
npm start
# Run on device/emulator with Android Studio or Xcode
```

### 4. Desktop Local Development
```bash
cd desktop
cp .env.example .env
# Points to: http://localhost:8000
npm run dev
```

---

## Production Setup

### Using DigitalOcean / AWS / Linux Server

1. **Backend Server**
```bash
# SSH into server
ssh root@your-server-ip

# Clone repo
git clone <your-repo> /opt/dms
cd /opt/dms

# Create .env
vi .env
# Add:
API_HOST=0.0.0.0
API_PORT=8000
ENVIRONMENT=production
DATABASE_URL=sqlite:////opt/dms/dairy.db
```

2. **Update Frontend to Point to Production**
```bash
# In frontend/.env or build configuration
VITE_API_URL=https://api.your-domain.com
```

3. **Build & Deploy**
```bash
# Backend (runs on server)
python -m gunicorn backend.main:app ...

# Frontend (deploy to web hosting)
npm run build  # Creates dist/
# Upload to nginx or Apache

# Mobile (submit to stores)
npm run build:android
npm run build:ios
# Upload APK/IPA to app stores

# Desktop (distribute installers)
npm run build  # Creates Windows .exe, macOS .dmg, Linux .AppImage
```

---

## Network Connectivity

### Local Network (All on same WiFi)
```bash
# Get your machine IP
ipconfig getifaddr en0  # macOS
hostname -I             # Linux
ipconfig                # Windows

# Use that IP in clients
REACT_APP_API_URL=http://192.168.1.100:8000
```

### Remote Access (Cloud Server)
```bash
VITE_API_URL=https://api.yourdomain.com
# Requires:
# - Domain name (yourdomain.com)
# - DNS pointing to server IP
# - SSL certificate (Let's Encrypt)
```

---

## Security Best Practices

1. **Never commit .env files** - Add to .gitignore:
```
.env
.env.local
.env.*.local
```

2. **Use strong passwords**
```bash
# Default shouldn't be used in production
# Change in backend before deploying
```

3. **Enable HTTPS**
```bash
# Get free SSL from Let's Encrypt
sudo certbot certonly --nginx -d api.yourdomain.com
```

4. **Restrict CORS in production**
```bash
# Instead of ALLOWED_ORIGINS=*
ALLOWED_ORIGINS=https://yourdomain.com,https://app.yourdomain.com
```

---

## Testing Connections

### Check Backend Health
```bash
# Local
curl http://localhost:8000/health

# Remote
curl https://api.yourdomain.com/health

# Expected response:
# {"status": "ok"}
```

### Check Mobile/Desktop Connection
```bash
# In app console/debugging:
fetch('http://your-api-url/health')
  .then(r => r.json())
  .then(d => console.log(d))
```

---

## Environment Variable Files (Templates)

### backend/.env.example
```
DATABASE_URL=sqlite:///./dairy.db
API_HOST=0.0.0.0
API_PORT=8000
ENVIRONMENT=development
```

### frontend/.env.example
```
VITE_API_URL=http://localhost:8000
```

### mobile/.env.example
```
REACT_APP_API_URL=http://localhost:8000
REACT_APP_ENV=development
```

### desktop/.env.example
```
VITE_REACT_APP_API_URL=http://localhost:8000
VITE_REACT_APP_ENV=development
```
