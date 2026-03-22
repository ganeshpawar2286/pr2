# Multi-Platform Deployment Guide

## Architecture
```
┌─────────────────────────────────┐
│  Backend Server (FastAPI)       │
│  - SQLite Database              │
│  - Port: 8000                   │
└─────────────────────────────────┘
         ↑         ↑         ↑
   API Calls  API Calls  API Calls
         │         │         │
    ┌────▼───┐ ┌──▼───┐ ┌──▼────┐
    │ Mobile │ │Web   │ │Desktop│
    │        │ │      │ │       │
    └────────┘ └──────┘ └───────┘
```

## Deployment Checklist

### 1. Backend Deployment

**On Production Server:**

```bash
# 1. Clone repository
git clone <your-repo> /opt/dms

# 2. Create virtual environment
cd /opt/dms
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r backend/requirements.txt

# 4. Run with production server (Gunicorn)
pip install gunicorn
gunicorn backend.main:app --workers 4 --worker-class uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000 --daemon

# 5. Setup Systemd service
sudo nano /etc/systemd/system/dms-backend.service
```

**Systemd Service File:**
```ini
[Unit]
Description=DMS Backend FastAPI Service
After=network.target

[Service]
Type=notify
User=www-data
WorkingDirectory=/opt/dms
Environment="PATH=/opt/dms/venv/bin"
ExecStart=/opt/dms/venv/bin/gunicorn backend.main:app --workers 4 --worker-class uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000

[Install]
WantedBy=multi-user.target
```

**Enable and Start:**
```bash
sudo systemctl daemon-reload
sudo systemctl enable dms-backend
sudo systemctl start dms-backend
sudo systemctl status dms-backend
```

### 2. Web Frontend Deployment

**Build:**
```bash
cd frontend
npm run build  # Creates dist/ folder
```

**Deploy to Nginx/Apache:**
```bash
# Copy built files
sudo cp -r dist/* /var/www/dms/

# Nginx config
sudo nano /etc/nginx/sites-available/dms
```

**Nginx Config:**
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        root /var/www/dms;
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

**Enable:**
```bash
sudo ln -s /etc/nginx/sites-available/dms /etc/nginx/sites-enabled/
sudo systemctl restart nginx
```

### 3. Mobile App Deployment

**Android:**
```bash
# Build release APK
cd mobile
npm run build:android

# Upload to Google Play Store:
# 1. Create Google Play Developer account ($25)
# 2. Create app listing
# 3. Upload APK via Play Console
# 4. Fill store listing details
# 5. Submit for review
```

**iOS:**
```bash
# Build release IPA
cd mobile
npm run build:ios

# Upload using Transporter app:
# 1. Get Apple Developer account ($99/year)
# 2. Create app in App Store Connect
# 3. Create signing certificates
# 4. Use Xcode/Transporter to upload IPA
# 5. Submit for review (24-48 hours)
```

### 4. Desktop App Deployment

**Create installers:**
```bash
cd desktop

# Windows
npm run build:win
# Output: dist/Dairy-Management-System-1.0.0.exe

# macOS
npm run build:mac
# Output: dist/Dairy-Management-System-1.0.0.dmg

# Linux
npm run build:linux
# Output: dist/Dairy-Management-System-1.0.0.AppImage
```

**Create download page:**
```html
<!-- downloads.html -->
<h1>Dairy Management System - Downloads</h1>

<h2>Windows</h2>
<a href="/downloads/dms-setup.exe">Download Installer (Latest)</a>

<h2>macOS</h2>
<a href="/downloads/dms-setup.dmg">Download for Mac (Latest)</a>

<h2>Linux</h2>
<a href="/downloads/dms-setup.AppImage">Download AppImage (Latest)</a>
```

## Environment Variables

### Backend (.env)
```
DATABASE_URL=sqlite:///./dairy.db
API_HOST=0.0.0.0
API_PORT=8000
ENVIRONMENT=production
```

### Web (.env)
```
VITE_API_URL=https://your-backend-server:8000
```

### Mobile/.env
```
REACT_APP_API_URL=https://your-backend-server:8000
```

### Desktop/.env
```
VITE_REACT_APP_API_URL=https://your-backend-server:8000
```

## Database Backup

**Automated daily backup:**
```bash
#!/bin/bash
# backup-db.sh
BACKUP_DIR="/backups/dms"
DB_FILE="/opt/dms/dairy.db"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

mkdir -p $BACKUP_DIR
cp $DB_FILE $BACKUP_DIR/dairy_$TIMESTAMP.db
gzip $BACKUP_DIR/dairy_$TIMESTAMP.db

# Keep only 30 days of backups
find $BACKUP_DIR -name "dairy_*.db.gz" -mtime +30 -delete
```

**Cron job:**
```
# Run backup daily at 2 AM
0 2 * * * /opt/dms/backup-db.sh
```

## SSL/HTTPS Setup

```bash
# Using Let's Encrypt + Certbot
sudo apt-get install certbot python3-certbot-nginx

sudo certbot certonly --nginx -d your-domain.com

# Auto-renew
sudo systemctl enable certbot.timer
sudo systemctl start certbot.timer
```

## Monitoring

**Check backend status:**
```bash
curl http://localhost:8000/health
```

**View logs:**
```bash
# Backend logs
sudo journalctl -u dms-backend -f

# Nginx logs
sudo tail -f /var/log/nginx/error.log
```

## Rollback Plan

If issues occur:
```bash
# Backend rollback
cd /opt/dms
git checkout stable  # Previous working version
sudo systemctl restart dms-backend

# Frontend rollback
sudo cp -r backups/dist-previous/* /var/www/dms/
sudo systemctl restart nginx
```

## Support Links
- FastAPI Deployment: https://fastapi.tiangolo.com/deployment/
- React Native Distribution: https://reactnative.dev/docs/signed-apk-android
- Electron Builder: https://www.electron.build/
- Let's Encrypt: https://letsencrypt.org/
