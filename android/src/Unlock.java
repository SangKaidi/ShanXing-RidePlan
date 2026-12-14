package cn.shanxing.rideplan;

import android.app.Dialog;
import android.net.Uri;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Only the APK's offline, network-disabled unlock page may talk to this object.
 * The map view can ask for the picker, but cannot read the file, PIN or plaintext.
 */
final class Unlock {
    private final MainActivity owner;
    private final int requestId;
    private final Uri file;
    private final Dialog dialog;
    private final WebView page;
    private boolean busy,done;

    Unlock(MainActivity owner, int requestId, Uri file) {
        this.owner=owner;this.requestId=requestId;this.file=file;
        dialog=new Dialog(owner,android.R.style.Theme_Material_Light_NoActionBar);
        page=new WebView(owner);
    }
    void show() throws Exception {
        String html;
        try(InputStream in=owner.getAssets().open("unlock.html");ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[2048];int n;
            while((n=in.read(b))!=-1)out.write(b,0,n);
            html=new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        dialog.setOnCancelListener(d->finish(false));
        dialog.setContentView(page);
        WebSettings s=page.getSettings();
        s.setJavaScriptEnabled(true);s.setBlockNetworkLoads(true);
        s.setAllowContentAccess(false);s.setAllowFileAccess(false);
        page.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        page.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                if(r.isForMainFrame()&&"data".equals(r.getUrl().getScheme()))return null;
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        page.addJavascriptInterface(this,"LocalUnlock");
        dialog.show();
        page.loadData(android.util.Base64.encodeToString(html.getBytes(StandardCharsets.UTF_8),android.util.Base64.NO_WRAP),"text/html","base64");
    }
    private void finish(boolean changed){
        if(done)return;
        done=true;
        dialog.dismiss();page.removeJavascriptInterface("LocalUnlock");page.destroy();
        owner.finishActivation(requestId,changed);
    }
    @JavascriptInterface public void cancel(){owner.runOnUiThread(()->{if(!busy)finish(false);});}
    @JavascriptInterface public void open(String code){
        owner.runOnUiThread(()->{
            if(done||busy||owner.isDestroyed())return;
            busy=true;dialog.setCancelable(false);
            owner.requests.execute(()->{
                String problem="激活码与文件不匹配，请检查是否来自同一次生成。";
                try(InputStream in=owner.getContentResolver().openInputStream(file)){
                    if(in==null)throw new IOException();
                    JSONObject config=new JSONObject(Activation.open(in,code));
                    String web=config.getString("web"),js=config.getString("js"),security=config.getString("security");
                    if(!valid(web)||!((js.isEmpty()&&security.isEmpty())||(valid(js)&&valid(security))))throw new IOException();
                    problem="设备安全存储不可用，请解锁手机后重试。";
                    owner.secrets.save(new JSONObject().put("web",web).put("js",js).put("security",security));
                    problem=null;
                }catch(IOException io){problem="无法读取文件，请重新选择完整的 .sx1 文件。";}
                catch(Exception ignored){}
                final String err=problem;
                owner.runOnUiThread(()->{
                    if(done||owner.isDestroyed()||owner.isFinishing())return;
                    if(err==null)finish(true);
                    else{
                        busy=false;dialog.setCancelable(true);
                        page.evaluateJavascript("failed("+JSONObject.quote(err)+")",null);
                    }
                });
            });
        });
    }
    private static boolean valid(String k){return k.matches("[0-9A-Za-z_-]{32}");}
    void dispose(){if(!done){done=true;dialog.dismiss();page.destroy();}}
}
