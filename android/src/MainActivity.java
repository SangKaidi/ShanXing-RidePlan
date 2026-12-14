package cn.shanxing.rideplan;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

/** All application assets are installed in the APK. Only named services use the network. */
public final class MainActivity extends Activity {
    static final String HOME="https://appassets.androidplatform.net";
    static final int SAVE=11,OPEN=12,LOCATE=13,IMPORT_SETTINGS=14;
    final ExecutorService requests=Executors.newSingleThreadExecutor();
    WebView browser;
    WebMessagePort app;
    Secrets secrets;
    Network network;
    GeolocationPermissions.Callback geo;
    ValueCallback<Uri[]> fileResult;
    String document;
    int saveId;
    int pendingImport=-1;
    Unlock unlock;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        secrets=new Secrets(this);
        network=new Network(this,secrets);
        browser=new WebView(this);
        setContentView(browser);
        WebSettings s=browser.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString()+" "+Network.UA);
        s.setGeolocationEnabled(true);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req) {
                Uri uri=req.getUrl();
                if(local(uri))return false;
                if(req.isForMainFrame()&&req.hasGesture()&&"https".equals(uri.getScheme()))
                    external(uri);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req) {
                Uri u=req.getUrl();
                if(!local(u))return null;
                String path=u.getPath();
                try{
                    if(path.startsWith("/_AMapService/"))return network.jsProxy(u);
                    if(path.equals("/"))path="/index.html";
                    if(path.contains("..")||!path.matches("/[a-zA-Z0-9_./-]+"))throw new IOException();
                    String type=path.endsWith(".html")?"text/html":path.endsWith(".css")?"text/css":
                        path.endsWith(".js")||path.endsWith(".mjs")?"text/javascript":path.endsWith(".wasm")?"application/wasm":
                        path.endsWith(".svg")?"image/svg+xml":path.endsWith(".png")?"image/png":"application/octet-stream";
                    return new WebResourceResponse(type,type.startsWith("text/")?"UTF-8":null,getAssets().open(path.substring(1)));
                }catch(Exception ex){
                    return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
                }
            }
            @Override public void onPageFinished(WebView view,String url){
                if(!url.equals(HOME+"/index.html"))return;
                if(app!=null)app.close();
                WebMessagePort[] channel=view.createWebMessageChannel();
                app=channel[0];
                app.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    @Override public void onMessage(WebMessagePort port,WebMessage msg){
                        if(app==channel[0])handle(msg.getData());
                    }
                });
                view.postWebMessage(new WebMessage("rideplan-native",new WebMessagePort[]{channel[1]}),Uri.parse(HOME));
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
                if(!HOME.equals(origin)){callback.invoke(origin,false,false);return;}
                if(checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED){
                    callback.invoke(origin,true,false);return;
                }
                geo=callback;
                requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},LOCATE);
            }
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(fileResult!=null)fileResult.onReceiveValue(null);
                fileResult=cb;
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),OPEN);}
                catch(Exception ex){fileResult=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        browser.loadUrl(HOME+"/index.html");
    }
    void finishActivation(int id,boolean changed){
        pendingImport=-1;unlock=null;
        if(!isFinishing()&&!isDestroyed())reply(id,changed?"{\"changed\":true}":"{}",null);
    }
    private void pickConfig(int id){
        if(pendingImport!=-1){reply(id,null,"请先完成正在进行的导入");return;}
        pendingImport=id;
        try {
            Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(open,IMPORT_SETTINGS);
        }catch(Exception e){pendingImport=-1;reply(id,null,"无法打开文件选择器");}
    }
    private boolean local(Uri uri){return "https".equals(uri.getScheme())&&"appassets.androidplatform.net".equals(uri.getAuthority());}
    private void external(Uri uri){
        try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}
        catch(Exception ex){Toast.makeText(this,"没有可打开此链接的应用",Toast.LENGTH_SHORT).show();}
    }
    private void handle(String text){
        try{
            JSONObject msg=new JSONObject(text);
            int id=msg.getInt("id");
            String op=msg.getString("op");
            JSONObject data=msg.getJSONObject("data");
            switch(op){
                case "setup":setup(id);break;
                case "importConfig":pickConfig(id);break;
                case "save":save(id,data);break;
                case "navigate":{
                    Uri u=Uri.parse(data.getString("link"));
                    if(!"https".equals(u.getScheme())||!"uri.amap.com".equals(u.getAuthority())||
                        !"/navigation".equals(u.getPath())||!"ride".equals(u.getQueryParameter("mode")))throw new JSONException("uri");
                    external(u);reply(id,"{}",null);break;
                }
                case "back":finish();break;
                default:requests.execute(()->{
                    try{reply(id,network.query(op,data),null);}
                    catch(Network.Failure e){reply(id,null,e.getMessage());}
                    catch(Exception e){reply(id,null,"请求失败，请检查网络及手机密钥配置");}
                });
            }
        }catch(Exception e){Toast.makeText(this,"无法完成本次操作",Toast.LENGTH_SHORT).show();}
    }
    private void reply(int id,String data,String error){
        runOnUiThread(()->{
            if(app==null||isFinishing())return;
            try{
                JSONObject r=new JSONObject().put("id",id);
                if(error==null)r.put("result",data);else r.put("error",error);
                app.postMessage(new WebMessage(r.toString()));
            }catch(Exception ignored){}
        });
    }
    private void save(int id,JSONObject data)throws Exception{
        if(document!=null){reply(id,null,"请完成上次保存");return;}
        String xml=data.getString("xml"),name=data.getString("file");
        if(!xml.startsWith("<?xml")||!xml.contains("<trkpt ")||!name.endsWith(".gpx")||xml.length()>24000000){
            reply(id,null,"GPX 无效或超过手机单次保存上限");return;
        }
        document=xml;saveId=id;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/gpx+xml").putExtra(Intent.EXTRA_TITLE,name);
        try{startActivityForResult(intent,SAVE);}
        catch(Exception ex){document=null;reply(id,null,"无法打开系统文件选择器");}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri file=result==RESULT_OK&&data!=null?data.getData():null;
        if(code==IMPORT_SETTINGS&&pendingImport!=-1){
            int id=pendingImport;
            if(file==null){finishActivation(id,false);return;}
            try{
                if(!"content".equals(file.getScheme()))throw new IOException();
                unlock=new Unlock(this,id,file);unlock.show();
            }catch(Exception ex){
                if(unlock!=null)unlock.dispose();
                unlock=null;pendingImport=-1;reply(id,null,"无法打开加密文件，请选择 .sx1 文件");
            }
        }else if(code==OPEN&&fileResult!=null){
            fileResult.onReceiveValue(file==null?null:new Uri[]{file});fileResult=null;
        }else if(code==SAVE&&document!=null){
            String xml=document;int id=saveId;document=null;
            if(file==null){reply(id,null,"已取消保存");return;}
            requests.execute(()->{
                try(OutputStream out=getContentResolver().openOutputStream(file,"wt")){
                    if(out==null)throw new IOException();
                    out.write(xml.getBytes(StandardCharsets.UTF_8));out.flush();
                }catch(Exception ex){reply(id,null,"文件写入失败，请换一个目录");return;}
                reply(id,"{}",null);
            });
        }
    }
    private void setup(int id){
        JSONObject saved;
        try{saved=secrets.read();}catch(Exception e){saved=new JSONObject();}
        JSONObject values=saved;
        LinearLayout form=new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        int edge=(int)(20*getResources().getDisplayMetrics().density);
        form.setPadding(edge,edge/2,edge,0);
        TextView description=new TextView(this);
        description.setText("Web 服务 Key 用于搜索和骑行规划。底图另需 Web 端 JS Key 与配套安全密钥。留空保留已有值。仅在本机加密保存，注意个人配额。");
        form.addView(description);
        String[] names={"web","js","security"},labels={"Web 服务 Key","Web 端 JS Key（可选）","JS 安全密钥（可选）"};
        EditText[] fields=new EditText[3];
        for(int j=0;j<3;j++){
            EditText item=new EditText(this);
            item.setHint(labels[j]+(values.optString(names[j]).isEmpty()?"":" · 已设置"));
            item.setTextSize(14);item.setSingleLine(true);
            item.setSaveEnabled(false);
            item.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            item.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
            fields[j]=item;form.addView(item);
        }
        Button register=new Button(this);register.setText("前往高德开放平台申请");
        register.setOnClickListener(v->external(Uri.parse("https://console.amap.com/dev/key/app")));
        form.addView(register);
        ScrollView scroll=new ScrollView(this);scroll.addView(form);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("高德服务配置").setView(scroll)
            .setPositiveButton("保存",null).setNegativeButton("取消",(d,w)->reply(id,"{}",null))
            .setNeutralButton("清除密钥",(d,w)->new AlertDialog.Builder(this).setMessage("清除本机所有高德凭据？")
              .setPositiveButton("清除",(dd,ww)->{secrets.clear();reply(id,"{\"changed\":true}",null);})
              .setNegativeButton("取消",(dd,ww)->reply(id,"{}",null)).setOnCancelListener(dd->reply(id,"{}",null)).show())
            .setOnCancelListener(d->reply(id,"{}",null)).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            try{
                JSONObject result=new JSONObject(values.toString());
                for(int j=0;j<3;j++){
                    String item=fields[j].getText().toString().trim();
                    if(item.isEmpty())continue;
                    if(!item.matches("[a-zA-Z0-9_-]{12,128}")){fields[j].setError("请检查密钥格式");return;}
                    result.put(names[j],item);
                }
                if(result.optString("js").isEmpty()!=result.optString("security").isEmpty()){
                    fields[2].setError("请同时填写 JS Key 和安全密钥");return;
                }
                secrets.save(result);dialog.dismiss();reply(id,"{\"changed\":true}",null);
            }catch(Exception err){Toast.makeText(this,"保存失败，请检查手机密钥库",Toast.LENGTH_SHORT).show();}
        });
    }
    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] results){
        super.onRequestPermissionsResult(code,perms,results);
        if(code==LOCATE&&geo!=null){
            geo.invoke(HOME,checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED,false);
            geo=null;
        }
    }
    @Override public void onBackPressed(){
        if(app==null){finish();return;}
        browser.evaluateJavascript("window.rideBack ? window.rideBack() : false",value->{if(!"true".equals(value))finish();});
    }
    @Override protected void onDestroy(){
        if(app!=null){app.close();app=null;}
        if(unlock!=null)unlock.dispose();
        requests.shutdownNow();browser.destroy();super.onDestroy();
    }
}
