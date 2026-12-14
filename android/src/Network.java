package cn.shanxing.rideplan;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;
import android.webkit.WebResourceResponse;

/** Allowlisted HTTPS requests. No generic URL, user key or raw network exception in the JS interface. */
final class Network {
    private final Secrets secrets;
    private final SharedPreferences quota;
    private final Map<String,Long> next = new HashMap<>();
    static final String UA = "ShanXingRidePlan/1.2 (Android; github.com/SangKaidi/ShanXing-RidePlan)";
    Network(Context context,Secrets secrets) {
        this.secrets=secrets;
        quota=context.getSharedPreferences("requests",Context.MODE_PRIVATE);
    }
    static final class Failure extends Exception {
        Failure(String msg){super(msg);}
    }
    private synchronized void waitTurn(String service) throws Exception {
        long now=SystemClock.elapsedRealtime();
        long wait=next.getOrDefault(service,0L)-now;
        if(wait>0)Thread.sleep(wait);
        next.put(service,SystemClock.elapsedRealtime()+(service.equals("amap")?420L:service.equals("dem")?420L:1200L));
        String day=new SimpleDateFormat("yyyyMMdd",Locale.ROOT).format(new Date());
        int count=day.equals(quota.getString(service,""))?quota.getInt(service+"Count",0):0;
        int limit=service.equals("amap")?150:service.equals("dem")?2500:60;
        if(count>=limit)throw new Failure("已达到本应用今日请求上限");
        quota.edit().putString(service,day).putInt(service+"Count",count+1).apply();
    }
    private static byte[] readAll(InputStream stream) throws IOException {
        try(InputStream input=stream; ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int count;
            while((count=input.read(buf))>=0){
                if(out.size()+count>24*1024*1024)throw new IOException();
                out.write(buf,0,count);
            }
            return out.toByteArray();
        }
    }
    private byte[] get(String url,String service) throws Exception {
        for(int i=0;i<2;i++){
            if(!service.equals("js"))waitTurn(service);
            HttpsURLConnection conn=(HttpsURLConnection)new URL(url).openConnection();
            try{
                conn.setRequestProperty("User-Agent",UA);
                if(service.equals("js"))conn.setRequestProperty("Referer",MainActivity.HOME+"/");
                conn.setUseCaches(false);
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(23000);
                int status=conn.getResponseCode();
                if(status>=500)throw new IOException();
                if(status!=200)throw new Failure("服务拒绝请求 HTTP "+status+"，请检查地点、网络和配额");
                return readAll(conn.getInputStream());
            }catch(IOException ex){
                if(i==1)throw new Failure("网络连接失败，请检查手机联网或稍后再试");
                Thread.sleep(800);
            }finally{conn.disconnect();}
        }
        throw new Failure("服务暂不可用");
    }
    private String fetch(String url,String service) throws Exception {
        return new String(get(url,service),StandardCharsets.UTF_8);
    }
    private String amap(String path,String params) throws Exception {
        String key=secrets.read().optString("web");
        if(key.isEmpty())throw new Failure("请先在手机设置中填写高德 Web 服务 Key");
        String result=fetch("https://restapi.amap.com/"+path+"?"+params+"&key="+Uri.encode(key),"amap");
        if(result.contains(key))throw new Failure("高德响应异常");
        return result;
    }
    private String coord(JSONArray p) throws Exception {
        double lon=p.getDouble(0),lat=p.getDouble(1);
        if(!(lon>=-180&&lon<180&&lat>=-90&&lat<=90))throw new Failure("坐标无效");
        return String.format(Locale.US,"%.6f,%.6f",lon,lat);
    }
    String query(String op,JSONObject v) throws Exception {
        switch(op){
            case "config":{
                JSONObject priv=secrets.read();
                return new JSONObject().put("web",!priv.optString("web").isEmpty())
                    .put("js",priv.optString("security").isEmpty()?"":priv.optString("js")).toString();
            }
            case "search":{
                String q=v.getString("term").trim();
                if(q.isEmpty()||q.length()>100)throw new Failure("请输入地点、道路或具体地址");
                String k=Uri.encode(q);
                if(!v.optBoolean("amap"))return fetch("https://photon.komoot.io/api/?limit=8&q="+k,"photon");
                if(v.optBoolean("tips"))return amap("v3/assistant/inputtips","keywords="+k);
                String out=amap("v5/place/text","page_size=10&keywords="+k);
                JSONObject json=new JSONObject(out);
                if(json.optInt("status")==1&&json.optJSONArray("pois")!=null&&json.optJSONArray("pois").length()==0)
                    return amap("v3/geocode/geo","address="+k);
                return out;
            }
            case "ride":{
                String a=coord(v.getJSONArray("start")),b=coord(v.getJSONArray("end"));
                if(a.equals(b))throw new Failure("请将两点分开");
                if(v.optBoolean("amap"))return amap("v5/direction/bicycling","origin="+a+"&destination="+b+"&alternative_route=3&show_fields=cost,navi,polyline");
                return fetch("https://brouter.de/brouter?lonlats="+a+"%7C"+b+"&profile=fastbike&alternativeidx=0&format=geojson","brouter");
            }
            case "dem":{
                JSONArray list=v.getJSONArray("points");
                if(list.length()==0||list.length()>100)throw new Failure("高程采样超出批量限制");
                StringJoiner lat=new StringJoiner(","),lon=new StringJoiner(",");
                for(int j=0;j<list.length();j++){
                    String[] pair=coord(list.getJSONArray(j)).split(",");
                    lon.add(pair[0]);lat.add(pair[1]);
                }
                return fetch("https://api.open-meteo.com/v1/elevation?latitude="+lat+"&longitude="+lon,"dem");
            }
            default:throw new Failure("不支持的操作");
        }
    }
    WebResourceResponse jsProxy(Uri uri) throws Exception {
        String path=uri.getPath().substring("/_AMapService".length());
        JSONObject conf=secrets.read();
        String code=conf.getString("security"),key=conf.getString("js");
        if(code.isEmpty()||key.isEmpty()||!key.equals(uri.getQueryParameter("key"))||
            !path.matches("/v[0-9]+/[A-Za-z0-9_./-]+")||path.contains("..")||uri.getQueryParameter("jscode")!=null)
            throw new Failure("地图请求无效");
        String host=path.equals("/v4/map/styles")?"webapi.amap.com":"restapi.amap.com";
        byte[] data=get("https://"+host+path+"?"+uri.getEncodedQuery()+"&jscode="+Uri.encode(code),"js");
        if(new String(data,StandardCharsets.UTF_8).contains(code))throw new Failure("地图响应异常");
        return new WebResourceResponse(uri.getQueryParameter("callback")==null?"application/json":"application/javascript","UTF-8",new ByteArrayInputStream(data));
    }
}
