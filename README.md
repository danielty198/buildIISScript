# buildToIIS - Automated IIS Deployment Tool

A comprehensive Node.js CLI tool for deploying preproduction Node.js applications to IIS (Internet Information Services) on Windows.

## Features

- ✅ **Automatic Port Checking** - Validates port availability using Windows netstat
- ✅ **Project Backup** - Creates timestamped backups before deployment (excluding node_modules)
- ✅ **Client URL Processing** - Automatically removes hardcoded server URLs for production
- ✅ **Client Build** - Runs `npm run build` for React/Vue/Angular projects
- ✅ **Health Check Endpoint** - Automatically adds `/api/health` route to your server
- ✅ **Static File Serving** - Configures Express to serve client build files
- ✅ **IIS Integration** - Creates and configures IIS websites with Classic application pools
- ✅ **Progress Logging** - Detailed step-by-step logging with time estimates
- ✅ **Automatic Recovery** - Health check validation after deployment

## Prerequisites

1. **Windows Server** with IIS installed
2. **Node.js** (v14 or higher recommended)
3. **iisnode** - [Download here](https://github.com/Azure/iisnode/releases)
4. **URL Rewrite Module** - [Download here](https://www.iis.net/downloads/microsoft/url-rewrite)
5. **Administrator privileges** for IIS management

## Installation

1. Copy the `buildToIIS` folder to your desired location (e.g., `C:\tools\buildToIIS`)

2. Run the installation script as Administrator:
   ```batch
   install.bat
   ```

3. Restart your command prompt to apply PATH changes

## Usage

### With Arguments (Skip Questionnaire)
```batch
buildToIIS <iisPort> <serverPort>
```

Example:
```batch
buildToIIS 3005 3009
```
- `3005` - The port where IIS will host your application
- `3009` - The current server port used in your development URLs

### Interactive Mode
```batch
buildToIIS
```
The script will prompt you for:
1. IIS hosting port (with availability check)
2. Current server port for URL replacement

## Project Structure Requirements

Your project should have one of these structures:

### Full-Stack Project (Client + Server)
```
my-project/
├── client/
│   ├── src/
│   ├── package.json
│   └── ... (React/Vue/Angular app)
└── server/
    ├── server.js (or index.js, app.js)
    ├── package.json
    └── node_modules/
```

### Server-Only Project
```
my-project/
└── server/
    ├── server.js (or index.js, app.js)
    ├── package.json
    └── node_modules/
```

## What the Script Does

### Step 1: Port Check (2 sec)
- Validates that the requested IIS port is available
- Shows list of occupied ports if the port is in use
- Offers option to choose different port or cancel

### Step 2: Backup Project (15 sec)
- Creates backup at `C:\Users\אוהד\Desktop\backups\{projectName}_backup_{timestamp}`
- Excludes `node_modules` folders to save space

### Step 3: Process Client URLs (10 sec) - *Only for client+server projects*
- Scans all files in the `client` folder
- Replaces `http://vm0099eged:{serverPort}` with empty string
- Example: `http://vm0099eged:3009/api/users` → `/api/users`

### Step 4: Build Client (60 sec) - *Only for client+server projects*
- Runs `npm run build` in the client folder
- Supports both `build` and `dist` output folders

### Step 5: Copy Build to Server (5 sec) - *Only for client+server projects*
- Copies the built client files to `server/build`

### Step 6: Add Health Route (3 sec)
- Adds `/api/health` endpoint to your server:
  ```javascript
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  ```

### Step 7: Add Static Serving (3 sec) - *Only for client+server projects*
- Adds static file serving code to server.js:
  ```javascript
  app.use(express.static(path.join(__dirname, 'build')));
  app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'build', 'index.html'));
  });
  ```

### Step 8: Copy IIS Files (5 sec)
- Copies `web.config` to server folder
- Copies `nodeiis` configuration folder to server

### Step 9: Deploy to IIS (20 sec)
- Copies server folder (with node_modules) to `C:\Users\אוהד\Desktop\iis\{projectName}_prod`
- If existing deployment found:
  - Stops the IIS website
  - Backs up existing production files
  - Removes old production folder
- Creates/updates IIS website with Classic application pool

### Step 10: Health Check (5 sec)
- Waits 2 seconds for server startup
- Sends HTTP request to `http://vm0099eged:{port}/api/health`
- Validates `{ status: 'ok' }` response
- Retries up to 3 times on failure

## Output Locations

| Path | Description |
|------|-------------|
| `C:\Users\אוהד\Desktop\backups\` | Project backups |
| `C:\Users\אוהד\Desktop\iis\` | Production deployments |

## Backup Naming Convention

- Project backup: `{projectName}_backup_{YYYY-MM-DD_HH-MM-SS}`
- Production backup: `{projectName}_prod_{YYYY-MM-DD_HH-MM-SS}`

## Troubleshooting

### Port Already in Use
The script will show you occupied ports and let you choose a different one.

### Health Check Fails
1. Check IIS logs at `C:\inetpub\logs\LogFiles`
2. Check iisnode logs in the application's `iisnode` folder
3. Verify iisnode is properly installed
4. Ensure the application pool identity has proper permissions

### Build Fails
1. Navigate to the client folder manually
2. Run `npm install` to ensure dependencies are installed
3. Run `npm run build` to see detailed error messages

### IIS Website Won't Start
1. Open IIS Manager
2. Check the Application Pool status
3. Review Event Viewer for errors
4. Verify Node.js path in web.config

## Configuration

### Changing Server Hostname
Edit `buildToIIS.js` and modify the `SERVER_HOSTNAME` constant:
```javascript
const SERVER_HOSTNAME = 'vm0099eged'; // Change this
```

### Changing Backup/IIS Paths
Edit `buildToIIS.js` and modify these constants:
```javascript
const BACKUP_BASE_PATH = path.join('C:', 'Users', 'אוהד', 'Desktop', 'backups');
const IIS_BASE_PATH = path.join('C:', 'Users', 'אוהד', 'Desktop', 'iis');
```

## License

Internal tool - For organization use only.

## Support

For issues or feature requests, contact the development team.
