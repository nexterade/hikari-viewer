package io.github.nexterade.hikariviewer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** A WebView in front of serve.py, which runs inside the app. */
public class MainActivity extends Activity {
    private static final int PICK_FILES = 1;
    private static final int ASK_STORAGE = 2;

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private boolean started;
    private boolean asking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0D0F14);
        setContentView(web);
        setUpWebView();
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
                .setMessage("HIKARI VIEWER reads and saves the files on this phone. Nothing is uploaded.")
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
                    done -> web.loadUrl(origin + "/"));
        } catch (Exception e) {
            started = false;
            new AlertDialog.Builder(this).setTitle("Could not start").setMessage(String.valueOf(e.getMessage()))
                    .setPositiveButton("Close", (dialog, which) -> finish()).show();
        }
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
