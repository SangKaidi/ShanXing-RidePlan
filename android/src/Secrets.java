package cn.shanxing.rideplan;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Personal credentials are stored on the phone under an Android Keystore key. */
final class Secrets {
    private static final String ALIAS = "shanxing.mobile.credentials.v1";
    private final SharedPreferences prefs;
    Secrets(Context context) {
        prefs=context.getSharedPreferences("amap_private",Context.MODE_PRIVATE);
    }
    boolean hasData(){return prefs.contains("data");}
    private SecretKey getOrCreate() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    synchronized JSONObject read() throws Exception {
        if(!prefs.contains("data"))return new JSONObject();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,getOrCreate(),new GCMParameterSpec(128,Base64.decode(prefs.getString("iv",""),0)));
        byte[] bytes=cipher.doFinal(Base64.decode(prefs.getString("data",""),0));
        return new JSONObject(new String(bytes,StandardCharsets.UTF_8));
    }
    synchronized void save(JSONObject values) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,getOrCreate());
        byte[] data=cipher.doFinal(values.toString().getBytes(StandardCharsets.UTF_8));
        if(!prefs.edit().putString("data",Base64.encodeToString(data,2)).putString("iv",Base64.encodeToString(cipher.getIV(),2)).commit())
            throw new java.io.IOException();
    }
    void clear(){prefs.edit().clear().apply();}
}
