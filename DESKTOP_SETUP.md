# Electron Desktop App Setup Guide

## Overview
- Targets: Windows, macOS, Linux
- Wraps React frontend with Electron
- Same backend API endpoints
- Can add desktop-specific features (file export, notifications)

## Prerequisites
```bash
# Node.js 14+ and npm
node --version
npm --version
```

## Step 1: Create Desktop Project Structure

```bash
# From project root
mkdir -p desktop/{src,public}
cd desktop
npm init -y
```

## Step 2: Install Dependencies

```bash
npm install electron --save-dev
npm install electron-builder --save-dev
npm install vite react react-dom typescript --save-dev
npm install axios react-query date-fns --save
```

## Step 3: Project Structure

```
desktop/
├── src/
│   ├── main.ts           # Electron main process
│   ├── preload.ts        # IPC bridge
│   ├── App.tsx           # Main React component (copy from web)
│   ├── index.tsx         # Entry point
│   └── api/              # Shared API client
├── public/
│   └── electron.js       # Electron entry point
├── vite.config.ts        # Vite config for React
├── electron-builder.yml  # Build config
└── package.json
```

## Step 4: Create Electron Main Process

Create `desktop/src/main.ts`:
```typescript
import { app, BrowserWindow, Menu } from 'electron'
import path from 'path'
import isDev from 'electron-is-dev'

let mainWindow

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.ts'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  const startUrl = isDev
    ? 'http://localhost:5173' // Vite dev server
    : `file://${path.join(__dirname, '../dist/index.html')}`

  mainWindow.loadURL(startUrl)

  if (isDev) mainWindow.webDevTools.openDevTools()
}

app.on('ready', createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

## Step 5: Configure Build

Create `desktop/package.json` scripts:
```json
{
  "scripts": {
    "dev": "concurrently \"npm run vite\" \"wait-on http://localhost:5173 && electron .\"",
    "vite": "vite",
    "build": "vite build && electron-builder",
    "build:win": "vite build && electron-builder --win",
    "build:mac": "vite build && electron-builder --mac",
    "build:linux": "vite build && electron-builder --linux"
  }
}
```

Create `desktop/electron-builder.yml`:
```yaml
appId: com.dairyms.desktop
productName: Dairy Management System
files:
  - dist
  - node_modules
directories:
  buildResources: assets
win:
  target:
    - nsis
    - portable
nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true
mac:
  icon: assets/icon.png
  target:
    - dmg

linux:
  icon: assets/icon.png
  target:
    - AppImage
```

## Step 6: API Configuration

Create `desktop/src/api/client.ts`:
```typescript
import axios from 'axios'

const API_URL = process.env.VITE_REACT_APP_API_URL || 'http://localhost:8000'

export const api = axios.create({
  baseURL: API_URL,
  timeout: 10000,
})
```

## Step 7: Run Development

```bash
cd desktop
npm install -D concurrently wait-on
npm run dev
```

## Step 8: Build & Package

### Windows
```bash
npm run build:win
# Output: dist/Dairy Management System Setup 1.0.0.exe
```

### macOS
```bash
npm run build:mac
# Output: dist/Dairy Management System-1.0.0.dmg
```

### Linux
```bash
npm run build:linux
# Output: dist/Dairy Management System-1.0.0.AppImage
```

## Desktop-Specific Features

### File Export
```typescript
import { ipcMain } from 'electron'
import fs from 'fs'

ipcMain.handle('export-data', async (_event, data) => {
  const filePath = `${app.getPath('documents')}/export.csv`
  fs.writeFileSync(filePath, data)
  return filePath
})
```

### Notifications
```typescript
import { Notification } from 'electron'

new Notification({
  title: 'Entry Created',
  body: 'New milk entry recorded',
}).show()
```

### System Tray
```typescript
import { Tray } from 'electron'

const tray = new Tray(path.join(__dirname, '../assets/icon.png'))
tray.setToolTip('Dairy Management System')
```

## Distribution

1. **Windows**: Distribute .exe installer (NSIS automatic setup)
2. **macOS**: Distribute .dmg (requires code signing for App Store)
3. **Linux**: Distribute .AppImage or .deb package

## Troubleshooting

**Port 5173 already in use:**
```bash
# Windows
netstat -ano | findstr :5173

# Mac/Linux
lsof -i :5173
```

**Electron won't start:**
```bash
npm run dev -- --verbose
```

**IPC communication fails:**
Ensure `contextIsolation: true` and preload bridge is set up correctly.
