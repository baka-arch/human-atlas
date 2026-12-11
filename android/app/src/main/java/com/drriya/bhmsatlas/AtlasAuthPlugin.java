package com.drriya.bhmsatlas;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "AtlasAuth")
public class AtlasAuthPlugin extends Plugin {
    private static final String ALIAS = "human-atlas-auth-v1";
    private SharedPreferences records() {
        return getContext().getSharedPreferences(ALIAS, Context.MODE_PRIVATE);
    }
    private String slot(PluginCall call) {
        String key = call.getString("key", "");
        if (!key.matches("[a-z0-9]+\\.(session|verifier|pending)")) throw new IllegalArgumentException();
        return key;
    }
    private SecretKey secret() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS, null);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    @PluginMethod
    public void read(PluginCall call) {
        try {
            String key = slot(call);
            String raw = records().getString(key,null);
            JSObject result = new JSObject();
            if (raw != null) {
                String[] parts = raw.split(":",2);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(parts[0],0)));
                cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
                result.put("value",new String(cipher.doFinal(Base64.decode(parts[1],0)),StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception e) { call.reject("Device credential storage unavailable"); }
    }
    @PluginMethod
    public void write(PluginCall call) {
        try {
            String key = slot(call);
            SharedPreferences.Editor edit = records().edit();
            String value = call.getString("value");
            if (call.getData().isNull("value")) edit.remove(key);
            else {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE,secret());
                cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
                String data = Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP) + ":" +
                    Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
                edit.putString(key,data);
            }
            if (!edit.commit()) throw new java.io.IOException();
            call.resolve();
        } catch (Exception e) { call.reject("Device credential storage unavailable"); }
    }
    @PluginMethod
    public void clear(PluginCall call) {
        try {
            String project = call.getString("project", "");
            if (!project.matches("[a-z0-9]+")) throw new IllegalArgumentException();
            if (!records().edit().remove(project + ".session").remove(project + ".pending")
                .remove(project + ".verifier").commit()) throw new java.io.IOException();
            call.resolve();
        } catch (Exception e) { call.reject("Device credentials could not be cleared"); }
    }
    @PluginMethod
    public void browse(PluginCall call) {
        try {
            Uri url = Uri.parse(call.getString("url",""));
            if (!"https".equals(url.getScheme()) || url.getHost()==null ||
                !url.getHost().matches("[a-z0-9]+\\.supabase\\.co") || url.getUserInfo()!=null ||
                url.getPort()!=-1 || !"/auth/v1/authorize".equals(url.getPath())) throw new IllegalArgumentException();
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE));
            call.resolve();
        } catch (Exception e) { call.reject("System browser unavailable"); }
    }
}
