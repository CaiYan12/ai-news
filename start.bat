@echo off
setlocal
pushd "%~dp0" || exit /b 1

where.exe /q node.exe
if errorlevel 1 (
    echo Node.js was not found. Install Node.js 24 and try again. 1>&2
    goto :failed
)

if not exist "node_modules\.bin\vite.cmd" (
    where.exe /q pnpm
    if errorlevel 1 (
        echo pnpm was not found. Run: npm install -g pnpm@10.26.2 1>&2
        goto :failed
    )
    echo Installing dependencies...
    call pnpm install --frozen-lockfile
    if errorlevel 1 goto :failed
)

call "node_modules\.bin\vite.cmd" --host 127.0.0.1 --open
if errorlevel 1 goto :failed

popd
exit /b 0

:failed
echo Could not start AI News. 1>&2
popd
pause
exit /b 1
