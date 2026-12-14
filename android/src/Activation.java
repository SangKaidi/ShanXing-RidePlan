package cn.shanxing.rideplan;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/** Encrypted local settings. SXK1 | 16 byte salt | 12 byte nonce | ciphertext | 16 byte tag. */
final class Activation {
    private Activation(){}
    static String open(InputStream input,String code) throws IOException, GeneralSecurityException {
        final String normal=code.toUpperCase(Locale.ROOT).replaceAll("[\\s-]","");
        if(!normal.matches("[23456789A-HJ-NP-Z]{16}"))throw new GeneralSecurityException();
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        byte[] buf=new byte[512];
        int n;
        while((n=input.read(buf))!=-1){
            if(n+bytes.size()>2048)throw new IOException();
            bytes.write(buf,0,n);
        }
        byte[] blob=bytes.toByteArray();
        if(blob.length<=48||!new String(blob,0,4,StandardCharsets.US_ASCII).equals("SXK1"))throw new IOException();
        PBEKeySpec spec=new PBEKeySpec(normal.toCharArray(),Arrays.copyOfRange(blob,4,20),210000,256);
        byte[] key=null,plain=null;
        try{
            key=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,blob,20,12));
            cipher.updateAAD("cn.shanxing.rideplan/SXK1".getBytes(StandardCharsets.US_ASCII));
            plain=cipher.doFinal(blob,32,blob.length-32);
            return new String(plain,StandardCharsets.UTF_8);
        }finally{
            spec.clearPassword();
            if(key!=null)Arrays.fill(key,(byte)0);
            if(plain!=null)Arrays.fill(plain,(byte)0);
        }
    }
}
