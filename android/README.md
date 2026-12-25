# Android app (APK)

The app runs `serve.py` with [Chaquopy](https://chaquo.com/chaquopy/) and shows it in a WebView. Termux is not needed.
It needs Android 7 or newer on a 64-bit (arm64) phone.

## Build it on GitHub

1. Push the repository to GitHub.
2. Open **Actions**, choose **apk**, press **Run workflow**.
3. Download the `hikari-viewer-apk-v<version>` artifact and install the APK inside.

Pushing a tag such as `v1.13.0` also attaches the APK to that release.

## Signing key (do this once, before giving the APK to anyone)

Without a key the workflow builds a debug APK, signed with a different throwaway key on every run.
Android then refuses to update it, and you must uninstall first, which clears the app's tabs and settings
(your files stay).

You do not download a keystore from anywhere: you create it yourself, once. In Termux:

```sh
pkg install openjdk-17
cd ~                       # not inside the repository
keytool -genkeypair -v -keystore hikari.keystore -alias hikari -keyalg RSA -keysize 2048 -validity 10000
```

It asks for a password (6 characters or more, write it down) and a few questions about you; press Enter
to skip them and type `yes` to confirm. Then turn the file into text:

```sh
base64 -w0 hikari.keystore > ~/storage/downloads/keystore.txt
cp hikari.keystore ~/storage/downloads/hikari.keystore     # your backup, move it somewhere private
```

If OpenJDK is too big to download, `openssl` makes the same kind of file and is much smaller
(run the `base64` lines above afterwards):

```sh
pkg install openssl-tool
cd ~
openssl req -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem -days 10000 -nodes -subj "/CN=HIKARI"
openssl pkcs12 -export -inkey key.pem -in cert.pem -name hikari -out hikari.keystore   # choose a password
rm key.pem cert.pem
```

In the repository: **Settings → Secrets and variables → Actions → New repository secret**, twice:

| Name | Value |
|---|---|
| `KEYSTORE_BASE64` | the whole content of `keystore.txt` |
| `KEYSTORE_PASSWORD` | the password you chose |

Delete `keystore.txt` afterwards. Keep the backup and the password: without them you cannot publish an update
that installs over the old one. Never commit the keystore or post it anywhere.
Run the **apk** workflow again, uninstall the debug app once, and install the new APK.

## Notes

- "Open with" and "Share": files on the phone's storage open in place, and saving changes the original.
  When the sending app gives no real file (a chat attachment, a cloud app), a copy is saved in
  `Download/HikariViewer` and opened instead.
- The app asks for "All files access". Google Play restricts that permission; installing from GitHub is fine.
- The server inside the app listens on `127.0.0.1` and only answers the app itself.
- The app and the Termux version keep separate tabs, history and settings. The files are the same.
- "Open folder" is hidden in the app: browse folders from the sidebar instead.
