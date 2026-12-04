# WebOS Desktop

A small desktop app (Electron) that opens WebOS in its own window, **full screen** by default.

- **F11** (or the full-screen button in the taskbar) enters and leaves full screen. WebOS remembers your choice.
- Web shortcuts set to open "in their own browser tab" open as real app windows.
- After the first start, WebOS and your installed apps open even without internet.
- Only one WebOS window runs at a time.

## Get the installers

The installers are built automatically on GitHub:

1. Open the repository → **Actions** → **Build desktop apps** → **Run workflow**.
2. When it finishes, open the run and download the files from **Artifacts** (`WebOS-windows-latest`, `WebOS-ubuntu-latest`).
3. To publish them on the **Releases** page, create a tag named like `desktop-v1.4.0` instead; the files are attached to a release.

You get: `WebOS-Setup-<version>.exe` (installer), `WebOS-Portable-<version>.exe` (no install), `WebOS-<version>.AppImage` and `WebOS-<version>.deb`.

## Try it on your computer

```
cd desktop
npm install
npm start
```

Set `WEBOS_URL` to open a different address (for example a local copy).
