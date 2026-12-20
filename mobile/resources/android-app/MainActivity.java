package com.ghsvilela.cpak;

import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Bundle;
import android.util.Log;
import android.webkit.SslErrorHandler;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.appcompat.app.AlertDialog;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private static final String CPAK_SELF_SIGNED_CN = "CPAK Self-Signed";
    private static final String TAG = "CPAK";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // CPAK is always dark, so keep both system bars transparent with light icons
        // instead of EdgeToEdge.enable(this)'s light navigation bar scrim.
        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(Color.TRANSPARENT),
            SystemBarStyle.dark(Color.TRANSPARENT)
        );
        Bridge bridge = getBridge();
        if (bridge != null) {
            bridge.setWebViewClient(new CpaksWebViewClient(bridge));
        }
    }

    @Override
    public void onBackPressed() {
        Bridge bridge = getBridge();
        if (bridge == null || isLocalConnectPage(bridge)) {
            super.onBackPressed();
            return;
        }
        showLeaveDialog(bridge);
    }

    private boolean isLocalConnectPage(Bridge bridge) {
        WebView webView = bridge.getWebView();
        String currentUrl = webView != null ? webView.getUrl() : null;
        String localUrl = bridge.getLocalUrl();
        if (currentUrl == null) return true;
        if (localUrl == null) return false;

        Uri current = Uri.parse(currentUrl);
        Uri local = Uri.parse(localUrl);
        return current.getScheme() != null
            && current.getScheme().equals(local.getScheme())
            && current.getHost() != null
            && current.getHost().equals(local.getHost())
            && current.getPort() == local.getPort();
    }

    private void showLeaveDialog(Bridge bridge) {
        new AlertDialog.Builder(this)
            .setTitle("Leave CPAK?")
            .setMessage("Go back to the connection screen to change servers, or close CPAK.")
            .setPositiveButton("Connection screen", (dialog, which) -> {
                WebView webView = bridge.getWebView();
                String localUrl = bridge.getLocalUrl();
                if (webView != null && localUrl != null) {
                    if (!localUrl.endsWith("/")) localUrl += "/";
                    webView.loadUrl(localUrl + "?switch=1");
                }
            })
            .setNegativeButton("Close app", (dialog, which) -> finish())
            .setNeutralButton("Cancel", null)
            .show();
    }

    /**
     * Allow the built-in CPAK self-signed certificate (HTTPS_MODE=self-signed)
     * while keeping normal certificate validation for every other host/cert.
     */
    private static class CpaksWebViewClient extends BridgeWebViewClient {
        CpaksWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            SslCertificate certificate = error != null ? error.getCertificate() : null;
            String issuedTo = certificate != null && certificate.getIssuedTo() != null
                ? certificate.getIssuedTo().getCName()
                : null;
            String issuedBy = certificate != null && certificate.getIssuedBy() != null
                ? certificate.getIssuedBy().getCName()
                : null;

            if (CPAK_SELF_SIGNED_CN.equals(issuedTo) && CPAK_SELF_SIGNED_CN.equals(issuedBy)) {
                Log.i(TAG, "Allowing CPAK self-signed certificate for " + error.getUrl());
                handler.proceed();
                return;
            }

            Log.w(TAG, "Rejecting untrusted SSL certificate for "
                + (error != null ? error.getUrl() : "unknown"));
            handler.cancel();
        }
    }
}
