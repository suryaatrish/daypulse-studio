package local.surya.daypulse;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private String pendingShortcutRoute = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        captureShortcutRoute(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureShortcutRoute(intent);
        applyShortcutRouteIfReady();
    }

    @Override
    public void onResume() {
        super.onResume();
        applyShortcutRouteIfReady();
    }

    private void captureShortcutRoute(Intent intent) {
        if (intent != null && intent.hasExtra("dp_route")) {
            String route = intent.getStringExtra("dp_route");
            if (route != null && route.startsWith("/")) {
                pendingShortcutRoute = route;
            }
            intent.removeExtra("dp_route");
        }
    }

    private void applyShortcutRouteIfReady() {
        if (pendingShortcutRoute == null || getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String targetRoute = pendingShortcutRoute;
        pendingShortcutRoute = null;
        getBridge().getWebView().postDelayed(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "window.location.assign(" + org.json.JSONObject.quote(targetRoute) + ");",
                    null
                );
            }
        }, 450);
    }
}
