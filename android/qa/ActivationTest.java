package cn.shanxing.rideplan;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import java.util.Locale;

/** Test fixtures are piped via stdin and never printed or stored. */
public class ActivationTest {
    static String open(byte[] b,String pin)throws Exception{
        return Activation.open(new ByteArrayInputStream(b),pin);
    }
    public static void main(String[] args)throws Exception{
        BufferedReader r=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
        String expected=r.readLine(), pin=r.readLine();
        byte[] b=Base64.getDecoder().decode(r.readLine());
        if(!open(b,pin.toLowerCase(Locale.ROOT)).equals(expected)) throw new AssertionError();
        try{open(b,(pin.charAt(0)=='A'?'B':'A')+pin.substring(1));throw new AssertionError();}
        catch(GeneralSecurityException ok){}
        b[b.length-1]^=1;
        try{open(b,pin);throw new AssertionError();}catch(GeneralSecurityException ok){}
        System.out.println("OK");
    }
}
