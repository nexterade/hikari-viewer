# Android app (APK)

The app runs `serve.py` with [Chaquopy](https://chaquo.com/chaquopy/) and shows it in a WebView. Termux is not needed.
It needs Android 7 or newer on a 64-bit (arm64) phone.

## Build it on GitHub

1. Push the repository to GitHub.
2. Open **Actions**, choose **apk**, press **Run workflow**.
3. Download the `hikari-viewer-apk` artifact and install the APK inside.

Pushing a tag such as `v1.13.0` also attaches the APK to that release.

## Signing key (do this once, before giving the APK to anyone)

Without a key the workflow builds a debug APK, signed with a different throwaway key on every run.
Android then refuses to update it, and you must uninstall first, which clears the app's tabs and settings
(your files stay). Create your own key, for example in Termux:

```sh
pkg install openjdk-17
keytool -genkeypair -v -keystore hikari.keystore -alias hikari -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 hikari.keystore
```

In the repository: **Settings → Secrets and variables → Actions**, add `KEYSTORE_BASE64` (the output above)
and `KEYSTORE_PASSWORD`. Keep `hikari.keystore` somewhere safe and never commit it.

## Notes

- The app asks for "All files access". Google Play restricts that permission; installing from GitHub is fine.
- The server inside the app listens on `127.0.0.1` and only answers the app itself.
- The app and the Termux version keep separate tabs, history and settings. The files are the same.
- "Open folder" is hidden in the app: browse folders from the sidebar instead.
