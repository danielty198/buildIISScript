@echo off
setlocal enabledelayedexpansion

echo.
echo ╔══════════════════════════════════════════════════════════════╗
echo ║              buildToIIS Installation Script                   ║
echo ║         Setting up global command for IIS deployment          ║
echo ╚══════════════════════════════════════════════════════════════╝
echo.

:: Get the directory where this script is located
set "SCRIPT_DIR=%~dp0"
set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

echo [INFO] Script directory: %SCRIPT_DIR%

:: Check if Node.js is installed
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH!
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

echo [OK] Node.js found

:: Create the buildToIIS.cmd wrapper script
echo [INFO] Creating buildToIIS command wrapper...

set "CMD_FILE=%SCRIPT_DIR%\buildToIIS.cmd"

(
echo @echo off
echo node "%SCRIPT_DIR%\buildToIIS.js" %%*
) > "%CMD_FILE%"

echo [OK] Created buildToIIS.cmd

:: Check if the script directory is already in PATH
echo %PATH% | findstr /i /c:"%SCRIPT_DIR%" >nul 2>nul
if %errorlevel% equ 0 (
    echo [INFO] Directory already in PATH
    goto :done
)

:: Add to User PATH
echo [INFO] Adding script directory to User PATH...

:: Get current user PATH
for /f "tokens=2*" %%a in ('reg query "HKCU\Environment" /v PATH 2^>nul') do set "USER_PATH=%%b"

:: Add our directory to PATH
if defined USER_PATH (
    setx PATH "%USER_PATH%;%SCRIPT_DIR%" >nul 2>nul
) else (
    setx PATH "%SCRIPT_DIR%" >nul 2>nul
)

if %errorlevel% equ 0 (
    echo [OK] Added to User PATH successfully
) else (
    echo [WARNING] Could not add to PATH automatically
    echo Please add the following directory to your PATH manually:
    echo %SCRIPT_DIR%
)

:: Also update current session PATH
set "PATH=%PATH%;%SCRIPT_DIR%"

:done
echo.
echo ╔══════════════════════════════════════════════════════════════╗
echo ║                  Installation Complete!                       ║
echo ╚══════════════════════════════════════════════════════════════╝
echo.
echo You can now use 'buildToIIS' from any command prompt.
echo.
echo Usage:
echo   buildToIIS [iisPort] [serverPort]
echo.
echo Examples:
echo   buildToIIS 3005 3009     - Deploy to port 3005, replace URLs with port 3009
echo   buildToIIS               - Interactive mode with questionnaire
echo.
echo NOTE: You may need to restart your command prompt for PATH changes to take effect.
echo.

pause
