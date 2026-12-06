# FunDesk WEB-OS Desktop

A small desktop app (Electron) that opens FunDesk WEB-OS in its own window, **full screen** by default.

- **F11** (or the full-screen button in the taskbar) enters and leaves full screen. FunDesk WEB-OS remembers your choice.
- Web shortcuts set to open "in their own browser tab" open as real app windows.
- After the first start, FunDesk WEB-OS and your installed apps open even without internet.
- Only one FunDesk WEB-OS window runs at a time.

## Get the installers

The installers are built automatically on GitHub:

1. Open the repository → **Actions** → **Build desktop apps** → **Run workflow**.
2. When it finishes, open the run and download the files from **Artifacts** (`FunDesk-WEB-OS-windows-latest`, `FunDesk-WEB-OS-ubuntu-latest`).
3. To publish them on the **Releases** page, create a tag named like `desktop-v1.4.0` instead; the files are attached to a release.

You get: `FunDesk-WEB-OS-Setup-<version>.exe` (installer), `FunDesk-WEB-OS-Portable-<version>.exe` (no install), `FunDesk-WEB-OS-<version>.AppImage` and `FunDesk-WEB-OS-<version>.deb`.

## Try it on your computer

```
cd desktop
npm install
npm start
```

Set `WEBOS_URL` to open a different address (for example a local copy).
