#!/usr/bin/env node

/**
 * buildToIIS - Automated IIS Deployment Script
 * Takes a preproduction Node.js project and deploys it to IIS
 * 
 * Usage: buildToIIS [iisPort] [serverPort]
 * Example: buildToIIS 3005 3009
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const readline = require('readline');
const http = require('http');

// Configuration
const BACKUP_BASE_PATH = path.join('C:', 'Users', 'אוהד', 'Desktop', 'backups');
const IIS_BASE_PATH = path.join('C:', 'Users', 'אוהד', 'Desktop', 'iis');
const SCRIPT_DIR = __dirname;
const SERVER_HOSTNAME = 'vm0099eged';

// Colors for console output
const colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m'
};

// Progress tracking
let currentStep = 0;
let totalSteps = 10;
const stepTimes = {
    'Port Check': 2,
    'Backup Project': 15,
    'Process Client URLs': 10,
    'Build Client': 60,
    'Copy Build to Server': 5,
    'Add Health Route': 3,
    'Add Static Serving': 3,
    'Copy IIS Files': 5,
    'Deploy to IIS': 20,
    'Health Check': 5
};

function log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    let color = colors.reset;
    let prefix = 'ℹ️';
    
    switch(type) {
        case 'success': color = colors.green; prefix = '✅'; break;
        case 'error': color = colors.red; prefix = '❌'; break;
        case 'warning': color = colors.yellow; prefix = '⚠️'; break;
        case 'step': color = colors.cyan; prefix = '🔄'; break;
        case 'progress': color = colors.blue; prefix = '📊'; break;
    }
    
    console.log(`${color}[${timestamp}] ${prefix} ${message}${colors.reset}`);
}

function logProgress(stepName) {
    currentStep++;
    const percentage = Math.round((currentStep / totalSteps) * 100);
    const remainingSteps = Object.keys(stepTimes).slice(currentStep);
    const estimatedTime = remainingSteps.reduce((acc, step) => acc + (stepTimes[step] || 5), 0);
    
    log(`Step ${currentStep}/${totalSteps} (${percentage}%) - ${stepName}`, 'step');
    log(`Estimated time remaining: ~${estimatedTime} seconds`, 'progress');
    console.log(`${'█'.repeat(Math.floor(percentage / 5))}${'░'.repeat(20 - Math.floor(percentage / 5))} ${percentage}%\n`);
}

function createReadlineInterface() {
    return readline.createInterface({ input: process.stdin, output: process.stdout });
}

async function question(rl, prompt) {
    return new Promise((resolve) => {
        rl.question(prompt, (answer) => resolve(answer.trim()));
    });
}

function isPortAvailable(port) {
    try {
        const result = execSync(`netstat -an | findstr ":${port}"`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        return !result.includes('LISTENING');
    } catch (error) {
        return true;
    }
}

function getUsedPorts() {
    try {
        const result = execSync('netstat -an | findstr "LISTENING"', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        const ports = new Set();
        result.split('\n').forEach(line => {
            const match = line.match(/:(\d+)\s/);
            if (match) ports.add(parseInt(match[1]));
        });
        return Array.from(ports).sort((a, b) => a - b);
    } catch (error) {
        return [];
    }
}

function getDateString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
}

function copyFolderSync(src, dest, excludeNodeModules = false) {
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        
        if (excludeNodeModules && entry.name === 'node_modules') continue;
        
        if (entry.isDirectory()) {
            copyFolderSync(srcPath, destPath, excludeNodeModules);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

function deleteFolderSync(folderPath) {
    if (fs.existsSync(folderPath)) fs.rmSync(folderPath, { recursive: true, force: true });
}

function hasClientFolder(projectPath) {
    return fs.existsSync(path.join(projectPath, 'client'));
}

function hasServerFolder(projectPath) {
    return fs.existsSync(path.join(projectPath, 'server'));
}

function processUrlsInFile(filePath, serverPort) {
    const urlPattern = new RegExp(`http://${SERVER_HOSTNAME}:${serverPort}`, 'g');
    try {
        let content = fs.readFileSync(filePath, 'utf8');
        const originalContent = content;
        content = content.replace(urlPattern, '');
        if (content !== originalContent) {
            fs.writeFileSync(filePath, content, 'utf8');
            log(`  Processed URLs in: ${filePath}`, 'info');
            return true;
        }
    } catch (error) { /* Skip binary files */ }
    return false;
}

function processUrlsInFolder(folderPath, serverPort) {
    let processedCount = 0;
    
    function processRecursively(currentPath) {
        const entries = fs.readdirSync(currentPath, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(currentPath, entry.name);
            if (entry.name === 'node_modules' || entry.name === '.git') continue;
            
            if (entry.isDirectory()) {
                processRecursively(fullPath);
            } else if (entry.isFile()) {
                const ext = path.extname(entry.name).toLowerCase();
                const processableExtensions = ['.js', '.jsx', '.ts', '.tsx', '.json', '.html', '.css', '.scss', '.env', '.config'];
                if (processableExtensions.includes(ext) || entry.name.startsWith('.env')) {
                    if (processUrlsInFile(fullPath, serverPort)) processedCount++;
                }
            }
        }
    }
    
    processRecursively(folderPath);
    return processedCount;
}

function addHealthRouteToServer(serverJsPath) {
    let content = fs.readFileSync(serverJsPath, 'utf8');
    if (content.includes('/api/health')) {
        log('Health route already exists in server.js', 'warning');
        return;
    }
    
    const appInitPatterns = [
        /(const\s+app\s*=\s*express\s*\(\s*\)\s*;?)/,
        /(let\s+app\s*=\s*express\s*\(\s*\)\s*;?)/,
        /(var\s+app\s*=\s*express\s*\(\s*\)\s*;?)/
    ];
    
    let matched = false;
    for (const pattern of appInitPatterns) {
        if (pattern.test(content)) {
            content = content.replace(pattern, `$1\n\n// Health check endpoint for IIS monitoring\napp.get('/api/health', (req, res) => res.json({ status: 'ok' }));\n`);
            matched = true;
            break;
        }
    }
    
    if (!matched) {
        log('Could not find express app initialization. Adding health route after requires.', 'warning');
        const requireEndIndex = content.lastIndexOf('require(');
        if (requireEndIndex !== -1) {
            const lineEnd = content.indexOf('\n', requireEndIndex);
            content = content.slice(0, lineEnd + 1) + 
                "\n// Health check endpoint for IIS monitoring\napp.get('/api/health', (req, res) => res.json({ status: 'ok' }));\n" + 
                content.slice(lineEnd + 1);
        }
    }
    
    fs.writeFileSync(serverJsPath, content, 'utf8');
    log('Added health route to server.js', 'success');
}

function addStaticServingToServer(serverJsPath) {
    let content = fs.readFileSync(serverJsPath, 'utf8');
    if (content.includes("express.static") && content.includes('build')) {
        log('Static serving already configured in server.js', 'warning');
        return;
    }
    
    if (!content.includes("require('path')") && !content.includes('require("path")')) {
        content = "const path = require('path');\n" + content;
    }
    
    const listenPatterns = [/(app\.listen\s*\()/, /(server\.listen\s*\()/];
    const staticServingCode = `
// Serve static files from React build
app.use(express.static(path.join(__dirname, 'build')));

// Handle React routing, return all requests to React app
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'build', 'index.html'));
});

`;
    
    let matched = false;
    for (const pattern of listenPatterns) {
        if (pattern.test(content)) {
            content = content.replace(pattern, staticServingCode + '$1');
            matched = true;
            break;
        }
    }
    
    if (!matched) {
        log('Could not find app.listen. Appending static serving code at the end.', 'warning');
        content += staticServingCode;
    }
    
    fs.writeFileSync(serverJsPath, content, 'utf8');
    log('Added static serving code to server.js', 'success');
}

function checkIISWebsiteExists(siteName) {
    try {
        const result = execSync(`powershell -Command "Import-Module WebAdministration; Get-Website -Name '${siteName}' | Select-Object -Property Name"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        return result.includes(siteName);
    } catch (error) {
        return false;
    }
}

function stopIISWebsite(siteName) {
    try {
        execSync(`powershell -Command "Import-Module WebAdministration; Stop-Website -Name '${siteName}'"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        log(`Stopped IIS website: ${siteName}`, 'success');
        return true;
    } catch (error) {
        log(`Could not stop website ${siteName}: ${error.message}`, 'warning');
        return false;
    }
}

function startIISWebsite(siteName) {
    try {
        execSync(`powershell -Command "Import-Module WebAdministration; Start-Website -Name '${siteName}'"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        log(`Started IIS website: ${siteName}`, 'success');
        return true;
    } catch (error) {
        log(`Could not start website ${siteName}: ${error.message}`, 'warning');
        return false;
    }
}

function createIISWebsite(siteName, physicalPath, port) {
    try {
        const poolName = `${siteName}Pool`;
        execSync(`powershell -Command "Import-Module WebAdministration; New-WebAppPool -Name '${poolName}' -Force"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        execSync(`powershell -Command "Import-Module WebAdministration; Set-ItemProperty -Path 'IIS:\\AppPools\\${poolName}' -Name 'managedPipelineMode' -Value 'Classic'"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        log(`Created application pool: ${poolName} (Classic mode)`, 'success');
        
        execSync(`powershell -Command "Import-Module WebAdministration; New-Website -Name '${siteName}' -PhysicalPath '${physicalPath}' -Port ${port} -ApplicationPool '${poolName}' -Force"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        log(`Created IIS website: ${siteName} on port ${port}`, 'success');
        return true;
    } catch (error) {
        log(`Failed to create IIS website: ${error.message}`, 'error');
        return false;
    }
}

function updateIISWebsitePath(siteName, physicalPath) {
    try {
        execSync(`powershell -Command "Import-Module WebAdministration; Set-ItemProperty -Path 'IIS:\\Sites\\${siteName}' -Name 'physicalPath' -Value '${physicalPath}'"`, 
            { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        log(`Updated website path for: ${siteName}`, 'success');
        return true;
    } catch (error) {
        log(`Failed to update website path: ${error.message}`, 'error');
        return false;
    }
}

async function checkHealth(port, retries = 3) {
    return new Promise((resolve) => {
        let attempts = 0;
        
        function attempt() {
            attempts++;
            log(`Health check attempt ${attempts}/${retries}...`, 'info');
            
            const req = http.request({
                hostname: SERVER_HOSTNAME,
                port: port,
                path: '/api/health',
                method: 'GET',
                timeout: 5000
            }, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        if (json.status === 'ok') {
                            resolve(true);
                        } else {
                            if (attempts < retries) setTimeout(attempt, 2000);
                            else resolve(false);
                        }
                    } catch (e) {
                        if (attempts < retries) setTimeout(attempt, 2000);
                        else resolve(false);
                    }
                });
            });
            
            req.on('error', () => {
                if (attempts < retries) setTimeout(attempt, 2000);
                else resolve(false);
            });
            
            req.on('timeout', () => {
                req.destroy();
                if (attempts < retries) setTimeout(attempt, 2000);
                else resolve(false);
            });
            
            req.end();
        }
        
        attempt();
    });
}

async function main() {
    console.log('\n' + colors.bright + colors.cyan);
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║                    buildToIIS Deployment Tool                 ║');
    console.log('║              Automated IIS Deployment for Node.js             ║');
    console.log('╚══════════════════════════════════════════════════════════════╝');
    console.log(colors.reset + '\n');
    
    const args = process.argv.slice(2);
    let iisPort, serverPort;
    const projectPath = process.cwd();
    const projectName = path.basename(projectPath);
    
    log(`Project detected: ${projectName}`, 'info');
    log(`Project path: ${projectPath}`, 'info');
    
    const hasClient = hasClientFolder(projectPath);
    const hasServer = hasServerFolder(projectPath);
    
    log(`Project structure: ${hasClient ? 'Client ✓' : 'Client ✗'} | ${hasServer ? 'Server ✓' : 'Server ✗'}`, 'info');
    
    if (!hasServer) {
        log('No server folder found! This script requires a server folder.', 'error');
        process.exit(1);
    }
    
    if (!hasClient) totalSteps = 7;
    
    const rl = createReadlineInterface();
    
    try {
        if (args.length >= 2) {
            iisPort = parseInt(args[0]);
            serverPort = parseInt(args[1]);
            log(`Using provided ports - IIS Port: ${iisPort}, Server Port: ${serverPort}`, 'info');
        } else {
            console.log('\n' + colors.yellow + '📋 Port Configuration' + colors.reset + '\n');
            
            while (true) {
                iisPort = parseInt(await question(rl, 'Enter the port you want to host on IIS: '));
                
                if (isNaN(iisPort) || iisPort < 1 || iisPort > 65535) {
                    log('Invalid port number. Please enter a number between 1 and 65535.', 'error');
                    continue;
                }
                
                logProgress('Port Check');
                
                if (!isPortAvailable(iisPort)) {
                    log(`Port ${iisPort} is currently occupied!`, 'warning');
                    const usedPorts = getUsedPorts().filter(p => p > 1000 && p < 10000);
                    log(`Currently used ports (1000-10000): ${usedPorts.join(', ')}`, 'info');
                    
                    const choice = await question(rl, 'Would you like to (1) Choose another port or (2) Cancel? Enter 1 or 2: ');
                    
                    if (choice === '2') {
                        log('Operation cancelled by user.', 'warning');
                        rl.close();
                        process.exit(0);
                    }
                    currentStep--;
                } else {
                    log(`Port ${iisPort} is available!`, 'success');
                    break;
                }
            }
            
            serverPort = parseInt(await question(rl, 'Enter the current server port (for URL replacement): '));
            
            if (isNaN(serverPort) || serverPort < 1 || serverPort > 65535) {
                log('Invalid server port number.', 'error');
                rl.close();
                process.exit(1);
            }
        }
        
        if (args.length >= 2) {
            logProgress('Port Check');
            if (!isPortAvailable(iisPort)) {
                log(`Port ${iisPort} is currently occupied!`, 'warning');
                const usedPorts = getUsedPorts().filter(p => p > 1000 && p < 10000);
                log(`Currently used ports (1000-10000): ${usedPorts.join(', ')}`, 'info');
                
                const choice = await question(rl, 'Would you like to (1) Choose another port or (2) Cancel? Enter 1 or 2: ');
                
                if (choice === '2') {
                    log('Operation cancelled by user.', 'warning');
                    rl.close();
                    process.exit(0);
                }
                
                iisPort = parseInt(await question(rl, 'Enter a new IIS port: '));
            } else {
                log(`Port ${iisPort} is available!`, 'success');
            }
        }
        
        rl.close();
        
        const dateString = getDateString();
        const backupName = `${projectName}_backup_${dateString}`;
        const backupPath = path.join(BACKUP_BASE_PATH, backupName);
        const prodFolderName = `${projectName}_prod`;
        const prodPath = path.join(IIS_BASE_PATH, prodFolderName);
        
        if (!fs.existsSync(BACKUP_BASE_PATH)) fs.mkdirSync(BACKUP_BASE_PATH, { recursive: true });
        if (!fs.existsSync(IIS_BASE_PATH)) fs.mkdirSync(IIS_BASE_PATH, { recursive: true });
        
        // Step: Backup Project
        logProgress('Backup Project');
        log(`Creating backup at: ${backupPath}`, 'info');
        copyFolderSync(projectPath, backupPath, true);
        log(`Backup created successfully!`, 'success');
        
        const serverPath = path.join(projectPath, 'server');
        let mainServerFile = path.join(serverPath, 'server.js');
        if (!fs.existsSync(mainServerFile)) {
            const alternatives = ['index.js', 'app.js', 'main.js'];
            for (const alt of alternatives) {
                const altPath = path.join(serverPath, alt);
                if (fs.existsSync(altPath)) {
                    mainServerFile = altPath;
                    log(`Using ${alt} as main server file`, 'info');
                    break;
                }
            }
        }
        
        if (hasClient) {
            const clientPath = path.join(projectPath, 'client');
            
            // Step: Process Client URLs
            logProgress('Process Client URLs');
            log(`Processing URLs with port ${serverPort} in client folder...`, 'info');
            const processedFiles = processUrlsInFolder(clientPath, serverPort);
            log(`Processed ${processedFiles} files with URL replacements`, 'success');
            
            // Step: Build Client
            logProgress('Build Client');
            log('Running npm run build in client folder...', 'info');
            try {
                execSync('npm run build', { cwd: clientPath, stdio: 'inherit' });
                log('Client build completed successfully!', 'success');
            } catch (error) {
                log(`Client build failed: ${error.message}`, 'error');
                process.exit(1);
            }
            
            // Step: Copy Build to Server
            logProgress('Copy Build to Server');
            const clientBuildPath = path.join(clientPath, 'build');
            const serverBuildPath = path.join(serverPath, 'build');
            
            if (!fs.existsSync(clientBuildPath)) {
                const distPath = path.join(clientPath, 'dist');
                if (fs.existsSync(distPath)) copyFolderSync(distPath, serverBuildPath);
                else { log('Build folder not found in client!', 'error'); process.exit(1); }
            } else {
                copyFolderSync(clientBuildPath, serverBuildPath);
            }
            log('Build folder copied to server!', 'success');
            
            // Step: Add Static Serving
            logProgress('Add Static Serving');
            if (fs.existsSync(mainServerFile)) addStaticServingToServer(mainServerFile);
            else { log(`Server file not found: ${mainServerFile}`, 'error'); process.exit(1); }
        }
        
        // Step: Add Health Route
        logProgress('Add Health Route');
        if (fs.existsSync(mainServerFile)) addHealthRouteToServer(mainServerFile);
        else { log(`Server file not found: ${mainServerFile}`, 'error'); process.exit(1); }
        
        // Step: Copy IIS Files
        logProgress('Copy IIS Files');
        const nodeiisSource = path.join(SCRIPT_DIR, 'nodeiis');
        const webConfigSource = path.join(SCRIPT_DIR, 'web.config');
        
        if (fs.existsSync(nodeiisSource)) {
            copyFolderSync(nodeiisSource, path.join(serverPath, 'nodeiis'));
            log('Copied nodeiis folder to server', 'success');
        } else {
            log('nodeiis folder not found in script directory!', 'warning');
        }
        
        if (fs.existsSync(webConfigSource)) {
            fs.copyFileSync(webConfigSource, path.join(serverPath, 'web.config'));
            log('Copied web.config to server', 'success');
        } else {
            log('web.config not found in script directory!', 'warning');
        }
        
        // Step: Deploy to IIS
        logProgress('Deploy to IIS');
        
        if (fs.existsSync(prodPath)) {
            log(`Production folder already exists: ${prodPath}`, 'warning');
            
            if (checkIISWebsiteExists(prodFolderName)) {
                log(`Stopping existing IIS website: ${prodFolderName}`, 'info');
                stopIISWebsite(prodFolderName);
            }
            
            const prodBackupName = `${prodFolderName}_${dateString}`;
            const prodBackupPath = path.join(BACKUP_BASE_PATH, prodBackupName);
            log(`Backing up existing production to: ${prodBackupPath}`, 'info');
            copyFolderSync(prodPath, prodBackupPath, true);
            
            log('Removing old production folder...', 'info');
            deleteFolderSync(prodPath);
        }
        
        log(`Copying server to production: ${prodPath}`, 'info');
        copyFolderSync(serverPath, prodPath, false);
        log('Server copied to production folder!', 'success');
        
        if (checkIISWebsiteExists(prodFolderName)) {
            updateIISWebsitePath(prodFolderName, prodPath);
            startIISWebsite(prodFolderName);
        } else {
            createIISWebsite(prodFolderName, prodPath, iisPort);
            startIISWebsite(prodFolderName);
        }
        
        // Step: Health Check
        logProgress('Health Check');
        log('Waiting 2 seconds for server to start...', 'info');
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        log(`Checking health at http://${SERVER_HOSTNAME}:${iisPort}/api/health`, 'info');
        const isHealthy = await checkHealth(iisPort);
        
        if (isHealthy) {
            console.log('\n' + colors.bright + colors.green);
            console.log('╔══════════════════════════════════════════════════════════════╗');
            console.log('║                    DEPLOYMENT SUCCESSFUL!                      ║');
            console.log('╚══════════════════════════════════════════════════════════════╝');
            console.log(colors.reset);
            log(`Application is now running at http://${SERVER_HOSTNAME}:${iisPort}`, 'success');
            log(`Health endpoint: http://${SERVER_HOSTNAME}:${iisPort}/api/health`, 'success');
            log(`Production path: ${prodPath}`, 'info');
            log(`Backup path: ${backupPath}`, 'info');
        } else {
            console.log('\n' + colors.bright + colors.red);
            console.log('╔══════════════════════════════════════════════════════════════╗');
            console.log('║                    DEPLOYMENT FAILED!                          ║');
            console.log('╚══════════════════════════════════════════════════════════════╝');
            console.log(colors.reset);
            log('Health check failed! The application may not be running correctly.', 'error');
            log('Please check the IIS logs and application logs for more details.', 'error');
            log(`You can restore from backup at: ${backupPath}`, 'info');
            process.exit(1);
        }
        
    } catch (error) {
        log(`An error occurred: ${error.message}`, 'error');
        console.error(error.stack);
        process.exit(1);
    }
}

main();
