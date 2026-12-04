package com.drriya.bhmsatlas;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Iterator;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run with connectedDebugAndroidTest on an attached private test device. */
@RunWith(AndroidJUnit4.class)
public class BundledReleaseTest {
    @Test
    public void bundledAssetsMatchReleaseWithoutNetworking() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.drriya.bhmsatlas", context.getPackageName());
        JSONObject manifest;
        try (InputStream input = context.getAssets().open("public/native-release.json")) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] bytes = new byte[4096];
            int count;
            while ((count = input.read(bytes)) != -1) output.write(bytes, 0, count);
            manifest = new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
        }
        JSONObject hashes = manifest.getJSONObject("hashes");
        JSONObject aliases = manifest.getJSONObject("aliases");
        Iterator<String> paths = hashes.keys();
        int chunks = 0;
        while (paths.hasNext()) {
            String path = paths.next();
            String physical = aliases.optString(path, path);
            try (InputStream input = context.getAssets().open("public" + physical)) {
                MessageDigest hash = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[32768];
                int length;
                while ((length = input.read(buffer)) != -1) hash.update(buffer, 0, length);
                StringBuilder actual = new StringBuilder();
                for (byte b : hash.digest()) actual.append(String.format("%02x", b & 255));
                assertEquals(path, hashes.getString(path), actual.toString());
            }
            if (path.endsWith(".bin.gz")) {
                chunks++;
                assertTrue(physical.endsWith(".gz.atlas"));
            }
        }
        assertEquals(15, chunks);
    }
}
