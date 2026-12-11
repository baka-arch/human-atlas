package com.drriya.bhmsatlas;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(AtlasFilesPlugin.class);
        registerPlugin(AtlasAuthPlugin.class);
        registerPlugin(AtlasNativeUiPlugin.class);
        super.onCreate(state);
    }
}
