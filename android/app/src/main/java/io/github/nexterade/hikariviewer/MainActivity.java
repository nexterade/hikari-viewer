package io.github.nexterade.hikariviewer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.system.Os;
import android.provider.Settings;
import android.view.WindowInsets;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** A WebView in front of serve.py, which runs inside the app. */
public class MainActivity extends Activity {
    private static final int PICK_FILES = 1;
    private static final int ASK_STORAGE = 2;

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private boolean started;
    private boolean asking;
    private boolean pageReady;
    private boolean keyboardUp;
    private boolean keyboardBefore;                           // as it was when you left
    private long keyboardGoneAt;
    private Intent incoming;                                  // "open with", waiting for the server
    private final JSONArray toOpen = new JSONArray();         // waiting for the page

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0D0F14);
        setContentView(web);
        setUpWebView();
        web.getViewTreeObserver().addOnGlobalLayoutListener(this::watchKeyboard);
        // not after a restart from recents: that would open (and copy) the same file again
        if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            incoming = getIntent();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        incoming = intent;
        if (started) takeIncoming();
    }

    @SuppressWarnings("deprecation")
    private void watchKeyboard() {
        boolean up;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsets insets = web.getRootWindowInsets();
            up = insets != null && insets.isVisible(WindowInsets.Type.ime());
        } else {
            Rect seen = new Rect();
            web.getWindowVisibleDisplayFrame(seen);
            up = web.getRootView().getHeight() - seen.bottom > 150 * getResources().getDisplayMetrics().density;
        }
        if (keyboardUp && !up) keyboardGoneAt = SystemClock.uptimeMillis();
        keyboardUp = up;
    }

    /** Leaving the app: note the keyboard. The system may hide it a moment before we are told. */
    @Override
    protected void onPause() {
        keyboardBefore = keyboardUp || SystemClock.uptimeMillis() - keyboardGoneAt < 500;
        super.onPause();
    }

    /** Back again: the keyboard returns only if it was open when you left. */
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused || !keyboardBefore) return;
        keyboardBefore = false;
        web.postDelayed(this::showKeyboard, 120);
        web.postDelayed(this::showKeyboard, 450);
    }

    private void showKeyboard() {
        if (!hasWindowFocus() || keyboardUp) return;
        web.requestFocus();
        web.evaluateJavascript("window.hvKeyboard&&window.hvKeyboard()", done -> {
            InputMethodManager input = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (input != null) input.showSoftInput(web, 0);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (started) return;
        if (hasStorage()) {
            startServer();
        } else if (!asking) {
            askForStorage();
        }
    }

    private boolean hasStorage() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private void askForStorage() {
        asking = true;
        new AlertDialog.Builder(this)
                .setTitle("Allow file access")
                .setMessage("HikariDesk reads and saves the files on this phone. Nothing is uploaded.")
                .setCancelable(false)
                .setPositiveButton("Allow", (dialog, which) -> {
                    asking = false;
                    if (Build.VERSION.SDK_INT >= 30) {
                        openStorageSettings();
                    } else {
                        requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE,
                                Manifest.permission.WRITE_EXTERNAL_STORAGE}, ASK_STORAGE);
                    }
                })
                .setNegativeButton("Exit", (dialog, which) -> finish())
                .show();
    }

    private void openStorageSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException e) {
            startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
        }
    }

    private void setUpWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setUserAgentString(s.getUserAgentString() + " HikariApp/1");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                deliver();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || "127.0.0.1".equals(url.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));   // links go to the browser
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "No app can open this link", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });

        // also gives the page its alert / confirm / prompt dialogs
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(intent, PICK_FILES);
                } catch (ActivityNotFoundException e) {
                    picking = null;
                    return false;
                }
                return true;
            }
        });
    }

    private void startServer() {
        started = true;
        try {
            File webDir = unpackWebFiles();
            if (!Python.isStarted()) Python.start(new AndroidPlatform(getApplicationContext()));
            String[] info = Python.getInstance().getModule("hvapp").callAttr("start",
                    webDir.getAbsolutePath(),
                    Environment.getExternalStorageDirectory().getAbsolutePath(),
                    getApplicationContext()).toString().split(" ");
            String origin = "http://127.0.0.1:" + info[0];
            CookieManager cookies = CookieManager.getInstance();
            cookies.setAcceptCookie(true);
            cookies.setCookie(origin, "hv=" + info[1] + "; Path=/; HttpOnly; SameSite=Lax",
                    done -> {
                        web.loadUrl(origin + "/");
                        takeIncoming();
                    });
        } catch (Exception e) {
            started = false;
            new AlertDialog.Builder(this).setTitle("Could not start").setMessage(String.valueOf(e.getMessage()))
                    .setPositiveButton("Close", (dialog, which) -> finish()).show();
        }
    }

    /** A file sent by another app: open the file itself when we can reach it, otherwise a copy. */
    @SuppressWarnings("deprecation")
    private void takeIncoming() {
        final Intent intent = incoming;
        incoming = null;
        if (intent == null) return;
        String action = intent.getAction();
        final Uri uri;
        final String text;
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
            text = null;
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            CharSequence shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            text = shared == null ? null : shared.toString();
        } else {
            return;
        }
        if (uri == null && text == null) return;
        final String type = intent.getType();
        new Thread(() -> {
            try {
                final JSONObject item = uri != null ? resolve(uri, type) : saveText(text);
                runOnUiThread(() -> {
                    toOpen.put(item);
                    deliver();
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "Could not open that file", Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    private void deliver() {
        if (!pageReady || toOpen.length() == 0) return;
        String items = toOpen.toString();
        while (toOpen.length() > 0) toOpen.remove(0);
        web.evaluateJavascript("window.hvIncoming=(window.hvIncoming||[]).concat(" + items + ");"
                + "window.hikariOpen&&window.hikariOpen()", null);
    }

    private JSONObject resolve(Uri uri, String type) throws IOException, JSONException {
        File root = Environment.getExternalStorageDirectory().getCanonicalFile();
        boolean fromFile = "file".equals(uri.getScheme());
        if (!fromFile && !"content".equals(uri.getScheme())) throw new IOException("Unsupported address");
        String name = fromFile ? uri.getLastPathSegment() : displayName(uri);
        File real = realFile(uri);
        if (real != null && real.isFile() && real.canRead() && real.getPath().startsWith(root.getPath() + "/")
                && (name == null || name.equals(real.getName()))) {
            return item(root, real, false);
        }
        // never read our own private files for another app
        if (fromFile) throw new IOException("Outside shared storage");
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("Empty");
            return item(root, saveCopy(root, safeName(name, type), in), true);
        }
    }

    private File realFile(Uri uri) {
        try {
            String path;
            if ("file".equals(uri.getScheme())) {
                path = uri.getPath();
            } else {
                try (ParcelFileDescriptor fd = getContentResolver().openFileDescriptor(uri, "r")) {
                    if (fd == null) return null;
                    path = Os.readlink("/proc/self/fd/" + fd.getFd());
                }
            }
            if (path == null) return null;
            for (String prefix : new String[]{"/mnt/user/0/emulated/", "/mnt/pass_through/0/emulated/", "/data/media/"}) {
                if (path.startsWith(prefix)) path = "/storage/emulated/" + path.substring(prefix.length());
            }
            return new File(path).getCanonicalFile();
        } catch (Exception e) {
            return null;
        }
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
            // some providers do not tell
        }
        return uri.getLastPathSegment();
    }

    private static String safeName(String name, String type) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").replaceAll("^\\.+", "");
        if (n.isEmpty()) n = "file";
        if (n.length() > 120) n = n.substring(n.length() - 120);
        if (n.indexOf('.') < 0 && type != null) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
            if (ext == null && type.startsWith("text/")) ext = "txt";
            if (ext != null) n = n + "." + ext;
        }
        return n;
    }

    /** Copies go to Download/HikariDesk and never replace an existing file. */
    private File saveCopy(File root, String name, InputStream in) throws IOException {
        File dir = new File(root, "Download/HikariDesk");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Cannot create " + dir);
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        File target = new File(dir, name);
        for (int k = 2; !target.createNewFile(); k++) target = new File(dir, base + "-" + k + ext);
        try (OutputStream out = new FileOutputStream(target)) {
            byte[] buffer = new byte[65536];
            for (int n = in.read(buffer); n > 0; n = in.read(buffer)) out.write(buffer, 0, n);
        }
        MediaScannerConnection.scanFile(this, new String[]{target.getPath()}, null, null);
        return target;
    }

    private JSONObject saveText(String text) throws IOException, JSONException {
        File root = Environment.getExternalStorageDirectory().getCanonicalFile();
        try (InputStream in = new java.io.ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8))) {
            return item(root, saveCopy(root, "shared.txt", in), true);
        }
    }

    private static JSONObject item(File root, File file, boolean copy) throws JSONException {
        return new JSONObject()
                .put("p", file.getPath().substring(root.getPath().length() + 1))
                .put("name", file.getName())
                .put("copy", copy);
    }

    /** serve.py needs real files, so the web files are copied out of the APK once per install. */
    private File unpackWebFiles() throws Exception {
        File target = new File(getFilesDir(), "web");
        long stamp = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
        SharedPreferences prefs = getSharedPreferences("app", MODE_PRIVATE);
        if (prefs.getLong("unpacked", -1) != stamp || !new File(target, "index.html").isFile()) {
            delete(target);
            copyAssets(getAssets(), "web", target);
            prefs.edit().putLong("unpacked", stamp).apply();
        }
        return target;
    }

    private static void copyAssets(AssetManager assets, String from, File to) throws IOException {
        String[] children = assets.list(from);
        if (children != null && children.length > 0) {
            if (!to.isDirectory() && !to.mkdirs()) throw new IOException("Cannot create " + to);
            for (String child : children) copyAssets(assets, from + "/" + child, new File(to, child));
            return;
        }
        try (InputStream in = assets.open(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buffer = new byte[65536];
            for (int n = in.read(buffer); n > 0; n = in.read(buffer)) out.write(buffer, 0, n);
        }
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILES || picking == null) return;
        Uri[] uris = null;
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                uris = new Uri[clip.getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                uris = new Uri[]{data.getData()};
            }
        }
        picking.onReceiveValue(uris);
        picking = null;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == ASK_STORAGE && !hasStorage()) finish();
    }

    /** Back closes menus and panels first, then leaves the app without losing the page. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.hikariBack&&window.hikariBack())", handled -> {
            if ("true".equals(handled)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }
}
