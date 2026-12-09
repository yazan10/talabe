import type { IncomingMessage, ServerResponse } from "node:http";
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const pool = new Pool({ connectionString: process.env.TALABE_DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 5 });
const cookieName = "talabe_session";
const statuses = ["pending","accepted","picked_up","on_the_way","delivered","cancelled"];
type User = { id:string; name:string; email:string|null; phone:string|null; role:string; avatarUrl:string|null; createdAt:string; companyId:string|null; subscriptionActive:boolean; subscriptionExpiresAt:string|null; vehicleType:string|null; licenseVerified:boolean|null; governorateId:string|null; regionId:string|null; countryCode?:string; localityName?:string|null; localityId?:string|null; online?:boolean };
function json(res:ServerResponse,status:number,data:any){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(data))}
function cookie(req:IncomingMessage,name:string){const header=req.headers.cookie||"";for(const part of header.split(";")){const [k,...v]=part.trim().split("=");if(k===name)return decodeURIComponent(v.join("="))}return null}
function cookieOut(res:ServerResponse,value:string,age:number){res.setHeader("Set-Cookie",`${cookieName}=${value}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=${age}`)}
function hash(v:string){return createHash("sha256").update(v).digest("hex")}
async function auth(req:IncomingMessage):Promise<User|null>{const raw=cookie(req,cookieName);if(!raw)return null;const q=await pool.query(`SELECT u.*,COALESCE(c.id,ec.id) company_id,dp.vehicle_type,dp.license_verified,dp.is_online FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN companies c ON c.owner_id=u.id LEFT JOIN company_employees ce ON ce.user_id=u.id LEFT JOIN companies ec ON ec.id=ce.company_id LEFT JOIN driver_profiles dp ON dp.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true LIMIT 1`,[hash(raw)]);if(!q.rowCount)return null;const u=q.rows[0];return{id:u.id,name:u.name,email:u.email,phone:u.phone,role:u.role,avatarUrl:u.avatar_url,createdAt:u.created_at,companyId:u.company_id,subscriptionActive:u.role==="user"||Boolean(u.company_id),subscriptionExpiresAt:null,vehicleType:u.vehicle_type,licenseVerified:u.license_verified,online:u.is_online,governorateId:u.governorate_id,regionId:u.region_id,countryCode:u.country_code||"PS",localityName:u.locality_name||null,localityId:u.locality_id||null}}
function safeUser(u:any){return{id:u.id,name:u.name,email:u.email,phone:u.phone,role:u.role,avatarUrl:u.avatar_url,createdAt:u.created_at,companyId:u.company_id||null,subscriptionActive:u.role==="user"||Boolean(u.company_id),subscriptionExpiresAt:null,vehicleType:u.vehicle_type||null,licenseVerified:u.license_verified??null,online:u.is_online??false,governorateId:u.governorate_id||null,regionId:u.region_id||null,countryCode:u.country_code||"PS",localityName:u.locality_name||null,localityId:u.locality_id||null}}
async function createSession(userId:string,res:ServerResponse){const token=randomBytes(32).toString("hex");await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 days')",[userId,hash(token)]);cookieOut(res,token,30*86400)}

async function adminAuth(req:IncomingMessage):Promise<any|null>{
 const raw=cookie(req,"talabe_admin_session");if(!raw)return null;
 const q=await pool.query("SELECT a.id,a.name,a.email,a.role FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>now() AND a.is_active=true LIMIT 1",[hash(raw)]);
 return q.rowCount?q.rows[0]:null;
}
function adminCookieOut(res:ServerResponse,value:string,age:number){res.setHeader("Set-Cookie",`talabe_admin_session=${value}; HttpOnly; Path=/api; SameSite=Lax; Secure; Max-Age=${age}`)}

function haversine(lat1:number,lon1:number,lat2:number,lon2:number){const R=6371,dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180,a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(a))}
async function roadMatrix(candidates:any[],destinationLat:number,destinationLng:number){
 const base=(process.env.OSRM_BASE_URL||"").trim().replace(/\/$/,"");
 if(!base||!candidates.length)return {provider:"haversine",routes:new Map<string,any>()};
 const batch=candidates.slice(0,40);
 const coords=[...batch.map((d:any)=>`${Number(d.current_lng)},${Number(d.current_lat)}`),`${destinationLng},${destinationLat}`].join(";");
 const destinationIndex=batch.length;
 const endpoint=`${base}/table/v1/driving/${coords}?sources=${batch.map((_:any,i:number)=>i).join(";")}&destinations=${destinationIndex}&annotations=duration,distance`;
 try{
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(4500),headers:{"Accept":"application/json"}});
  if(!response.ok)return {provider:"haversine",routes:new Map<string,any>()};
  const data:any=await response.json();
  if(data.code!=="Ok"||!Array.isArray(data.durations)||!Array.isArray(data.distances))return {provider:"haversine",routes:new Map<string,any>()};
  const routes=new Map<string,any>();
  batch.forEach((d:any,i:number)=>{const duration=data.durations[i]?.[0],distance=data.distances[i]?.[0];if(Number.isFinite(duration)&&Number.isFinite(distance))routes.set(String(d.user_id),{duration_seconds:duration,distance_km:distance/1000,provider:"osrm"});});
  return {provider:"osrm",routes};
 }catch{return {provider:"haversine",routes:new Map<string,any>()};}
}
function normalizePhone(v:string){return v.replace(/[^0-9+]/g,"")}
export default async function handler(req:IncomingMessage,res:ServerResponse){
 try{
  if(!process.env.TALABE_DATABASE_URL)return json(res,503,{error:"Database not configured"});
  const url=new URL(req.url||"/api", "https://talabe.invalid");
  // Vercel catch-all functions may expose the matched segments as req.query.route.
  // Prefer that parameter when present; otherwise fall back to the original request URL.
  const routeValue=(req as any).query?.route;
  const routePath=Array.isArray(routeValue)?routeValue.join("/"):typeof routeValue==="string"?routeValue:"";
  const rawPath=routePath||url.pathname;
  const path=rawPath.replace(/^\/api\/?/,"").replace(/^\/+|\/+$/g,"").replace(/^index\//,"");
  const method=req.method||"GET";
  let body:any={};if(["POST","PATCH","PUT"].includes(method)){let raw="";for await(const chunk of req)raw+=chunk;if(raw){try{body=JSON.parse(raw)}catch{return json(res,400,{error:"Invalid JSON"})}}}


  if((path===""||path==="health")&&method==="GET")return json(res,200,{ok:true,service:"talabe-api",timestamp:new Date().toISOString()});

  if(path==="site/settings"&&method==="GET"){
   const q=await pool.query("SELECT key,value FROM admin_site_settings WHERE key IN ('homepage.notice','site.maintenance')");
   const settings:Record<string,any>={};for(const row of q.rows)settings[row.key]=row.value;
   return json(res,200,{settings});
  }

  if(path==="admin/auth/login"&&method==="POST"){
   const email=String(body.email||"").trim().toLowerCase(),password=String(body.password||"");
   if(!email||!password)return json(res,400,{error:"أدخل البريد وكلمة المرور"});
   const q=await pool.query("SELECT id,name,email,role,password_hash FROM admin_accounts WHERE lower(email)=lower($1) AND is_active=true LIMIT 1",[email]);
   if(!q.rowCount||!bcrypt.compareSync(password,q.rows[0].password_hash))return json(res,401,{error:"بيانات الدخول غير صحيحة"});
   const token=randomBytes(32).toString("hex");
   await pool.query("INSERT INTO admin_sessions(admin_id,token_hash,expires_at) VALUES($1,$2,now()+interval '12 hours')",[q.rows[0].id,hash(token)]);
   await pool.query("UPDATE admin_accounts SET last_login_at=now(),updated_at=now() WHERE id=$1",[q.rows[0].id]);
   adminCookieOut(res,token,12*60*60);
   return json(res,200,{ok:true,admin:{id:q.rows[0].id,name:q.rows[0].name,email:q.rows[0].email,role:q.rows[0].role}});
  }
  if(path==="admin/auth/logout"&&method==="POST"){
   const raw=cookie(req,"talabe_admin_session");if(raw)await pool.query("DELETE FROM admin_sessions WHERE token_hash=$1",[hash(raw)]);
   adminCookieOut(res,"",0);return json(res,200,{ok:true});
  }

  if(path==="admin/auth/password"&&method==="PATCH"){
   const admin=await adminAuth(req);if(!admin)return json(res,401,{error:"Unauthorized"});
   const currentPassword=String(body.currentPassword||""),newPassword=String(body.newPassword||"");
   if(newPassword.length<12)return json(res,400,{error:"كلمة المرور الجديدة يجب أن تكون 12 حرفاً على الأقل"});
   const q=await pool.query("SELECT password_hash FROM admin_accounts WHERE id=$1",[admin.id]);
   if(!q.rowCount||!bcrypt.compareSync(currentPassword,q.rows[0].password_hash))return json(res,400,{error:"كلمة المرور الحالية غير صحيحة"});
   await pool.query("UPDATE admin_accounts SET password_hash=$2,updated_at=now() WHERE id=$1",[admin.id,bcrypt.hashSync(newPassword,12)]);
   const raw=cookie(req,"talabe_admin_session");
   await pool.query("DELETE FROM admin_sessions WHERE admin_id=$1 AND token_hash<>$2",[admin.id,raw?hash(raw):""]);
   await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id) VALUES($1,'admin.password_changed','admin',$1)",[admin.id]);
   return json(res,200,{ok:true});
  }

  if(path==="admin/auth/me"&&method==="GET"){
   const admin=await adminAuth(req);return admin?json(res,200,{admin}):json(res,401,{error:"Unauthorized"});
  }
  if(path.startsWith("admin/")&&!path.startsWith("admin/auth/")&&path!=="admin/verify-driver"&&path!=="admin/road-reports"&&!/^admin\/road-reports\/[0-9a-f-]+$/i.test(path)){
   const admin=await adminAuth(req);if(!admin)return json(res,401,{error:"Unauthorized"});
   if(path==="admin/overview"&&method==="GET"){
    const [users,drivers,orders,today]=await Promise.all([
     pool.query("SELECT COUNT(*)::int total,COUNT(*) FILTER(WHERE is_active)::int active FROM users"),
     pool.query("SELECT COUNT(*)::int total,COUNT(*) FILTER(WHERE is_online)::int online,COUNT(*) FILTER(WHERE license_verified)::int verified FROM driver_profiles"),
     pool.query("SELECT COUNT(*)::int total,COUNT(*) FILTER(WHERE status='pending')::int pending,COUNT(*) FILTER(WHERE status='delivered')::int delivered FROM orders"),
     pool.query("SELECT COUNT(*)::int total FROM orders WHERE created_at>=date_trunc('day',now())")
    ]);
    return json(res,200,{users:users.rows[0],drivers:drivers.rows[0],orders:orders.rows[0],today:today.rows[0]});
   }
   if(path==="admin/users"&&method==="GET"){
    const term=String(url.searchParams.get("q")||"").trim(),role=String(url.searchParams.get("role")||"").trim();
    const q=await pool.query("SELECT u.id,u.name,u.email,u.phone,u.role,u.is_active,u.created_at,dp.license_verified FROM users u LEFT JOIN driver_profiles dp ON dp.user_id=u.id WHERE ($1='' OR u.name ILIKE '%'||$1||'%' OR COALESCE(u.email,'') ILIKE '%'||$1||'%' OR COALESCE(u.phone,'') ILIKE '%'||$1||'%') AND ($2='' OR u.role=$2) ORDER BY u.created_at DESC LIMIT 200",[term,role]);
    return json(res,200,{users:q.rows});
   }
   if(path==="admin/orders"&&method==="GET"){
    const status=String(url.searchParams.get("status")||"").trim();
    const q=await pool.query("SELECT o.id,o.customer_id,o.driver_id,o.status,o.total_amount,o.delivery_fee,o.address,o.created_at,c.name customer_name,d.name driver_name FROM orders o JOIN users c ON c.id=o.customer_id LEFT JOIN users d ON d.id=o.driver_id WHERE ($1='' OR o.status=$1) ORDER BY o.created_at DESC LIMIT 200",[status]);
    return json(res,200,{orders:q.rows});
   }
   const activeMatch=path.match(/^admin\/users\/([0-9a-f-]+)\/active$/i);
   if(activeMatch&&method==="PATCH"){
    if(typeof body.active!=="boolean")return json(res,400,{error:"active boolean required"});
    const q=await pool.query("UPDATE users SET is_active=$2,updated_at=now() WHERE id=$1 RETURNING id,name,email,role,is_active",[activeMatch[1],body.active]);
    if(!q.rowCount)return json(res,404,{error:"User not found"});
    if(!body.active)await pool.query("UPDATE driver_profiles SET is_online=false WHERE user_id=$1",[activeMatch[1]]);
    await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id,details) VALUES($1,$2,'user',$3,jsonb_build_object('active',$4))",[admin.id,body.active?"user.activated":"user.deactivated",activeMatch[1],body.active]);
    return json(res,200,{ok:true,user:q.rows[0]});
   }
   const verifyMatch=path.match(/^admin\/drivers\/([0-9a-f-]+)\/verify$/i);
   if(verifyMatch&&method==="PATCH"){
    if(typeof body.verified!=="boolean")return json(res,400,{error:"verified boolean required"});
    const q=await pool.query("UPDATE driver_profiles SET license_verified=$2,updated_at=now() WHERE user_id=$1 RETURNING user_id,license_verified",[verifyMatch[1],body.verified]);
    if(!q.rowCount)return json(res,404,{error:"Driver profile not found"});
    await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id,details) VALUES($1,$2,'driver',$3,jsonb_build_object('verified',$4))",[admin.id,body.verified?"driver.verified":"driver.unverified",verifyMatch[1],body.verified]);
    return json(res,200,{ok:true,driver:q.rows[0]});
   }

   const orderStatusMatch=path.match(/^admin\/orders\/([0-9a-f-]+)\/status$/i);
   if(orderStatusMatch&&method==="PATCH"){
    const nextStatus=String(body.status||"");
    if(!["pending","accepted","picked_up","on_the_way","delivered","cancelled"].includes(nextStatus))return json(res,400,{error:"حالة الطلب غير صالحة"});
    const q=await pool.query("UPDATE orders SET status=$2,updated_at=now(),accepted_at=CASE WHEN $2='accepted' THEN COALESCE(accepted_at,now()) ELSE accepted_at END,delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END WHERE id=$1 RETURNING id,customer_id,driver_id,status",[orderStatusMatch[1],nextStatus]);
    if(!q.rowCount)return json(res,404,{error:"Order not found"});
    const order=q.rows[0];
    if(order.driver_id)await pool.query("UPDATE driver_profiles SET active_orders=(SELECT COUNT(*)::int FROM orders WHERE driver_id=$1 AND status IN ('accepted','picked_up','on_the_way')) WHERE user_id=$1",[order.driver_id]);
    await pool.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'تحديث حالة الطلب',$2,jsonb_build_object('orderId',$3,'status',$4))",[order.customer_id,"تم تحديث حالة طلبك إلى "+nextStatus,order.id,nextStatus]);
    if(order.driver_id)await pool.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'تحديث إداري للطلب',$2,jsonb_build_object('orderId',$3,'status',$4))",[order.driver_id,"تم تحديث حالة الطلب إلى "+nextStatus,order.id,nextStatus]);
    await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id,details) VALUES($1,'order.status_changed','order',$2,jsonb_build_object('status',$3))",[admin.id,order.id,nextStatus]);
    return json(res,200,{ok:true,order});
   }

   if(path==="admin/announcements"&&method==="GET"){
    const q=await pool.query("SELECT id,title,body,audience,is_published,starts_at,ends_at,created_at FROM admin_announcements ORDER BY created_at DESC LIMIT 100");
    return json(res,200,{announcements:q.rows});
   }
   if(path==="admin/announcements"&&method==="POST"){
    const title=String(body.title||"").trim(),content=String(body.body||"").trim(),audience=String(body.audience||"all");
    if(!title||!content||!["all","customers","drivers","companies"].includes(audience))return json(res,400,{error:"عنوان ونص وجمهور صالح مطلوبة"});
    const q=await pool.query("INSERT INTO admin_announcements(title,body,audience,is_published,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,title,body,audience,is_published,created_at",[title,content,audience,Boolean(body.isPublished),admin.id]);
    if(Boolean(body.isPublished))await pool.query("INSERT INTO notifications(user_id,title,body,data) SELECT u.id,$1,$2,jsonb_build_object('announcementId',$3,'audience',$4) FROM users u WHERE u.is_active=true AND ($4='all' OR ($4='customers' AND u.role='user') OR ($4='drivers' AND u.role='driver') OR ($4='companies' AND u.role='company'))",[title,content,q.rows[0].id,audience]);
    await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id) VALUES($1,'announcement.created','announcement',$2)",[admin.id,q.rows[0].id]);
    return json(res,201,{announcement:q.rows[0]});
   }
   if(path==="admin/site-settings"&&method==="GET"){
    const q=await pool.query("SELECT key,value,updated_at FROM admin_site_settings ORDER BY key");
    return json(res,200,{settings:q.rows});
   }
   if(path==="admin/site-settings"&&method==="PATCH"){
    const key=String(body.key||"").trim();if(!/^[a-z0-9_.-]{2,80}$/i.test(key)||body.value===undefined)return json(res,400,{error:"مفتاح أو قيمة غير صالحة"});
    const q=await pool.query("INSERT INTO admin_site_settings(key,value,updated_by,updated_at) VALUES($1,$2::jsonb,$3,now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING key,value,updated_at",[key,JSON.stringify(body.value),admin.id]);
    await pool.query("INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id) VALUES($1,'site_setting.updated','site_setting',$2)",[admin.id,key]);
    return json(res,200,{setting:q.rows[0]});
   }
   if(path==="admin/audit"&&method==="GET"){
    const q=await pool.query("SELECT l.id,l.action,l.target_type,l.target_id,l.details,l.created_at,a.name admin_name FROM admin_audit_logs l LEFT JOIN admin_accounts a ON a.id=l.admin_id ORDER BY l.created_at DESC LIMIT 100");
    return json(res,200,{logs:q.rows});
   }
   return json(res,404,{error:"Admin route not found"});
  }

  if(path==="admin/verify-driver"&&method==="POST"){const expected=process.env.TALABE_ADMIN_KEY||"",provided=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");if(!expected||!provided||!timingSafeEqual(createHash("sha256").update(expected).digest(),createHash("sha256").update(provided).digest()))return json(res,401,{error:"Unauthorized"});if(!body.driverId||typeof body.verified!=="boolean")return json(res,400,{error:"driverId and verified required"});const q=await pool.query("UPDATE driver_profiles SET license_verified=$2,updated_at=now() WHERE user_id=$1 RETURNING user_id,license_verified",[body.driverId,body.verified]);if(!q.rowCount)return json(res,404,{error:"Driver profile not found"});await pool.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,$2,$3,jsonb_build_object('verified',$4))",[body.driverId,"تحديث توثيق السائق",body.verified?"تم توثيق رخصتك ويمكنك استقبال الطلبات":"تم إيقاف توثيق الرخصة",body.verified]);return json(res,200,{ok:true,driver:q.rows[0]})}
    if(path==="admin/road-reports"&&method==="GET"){
   const expected=process.env.TALABE_ADMIN_KEY||"",provided=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
   if(!expected||!provided||!timingSafeEqual(createHash("sha256").update(expected).digest(),createHash("sha256").update(provided).digest()))return json(res,401,{error:"Unauthorized"});
   const q=await pool.query("SELECT id,reporter_id,report_type,severity,latitude,longitude,description,status,expires_at,created_at FROM road_reports WHERE status='pending' AND expires_at>now() ORDER BY severity DESC,created_at DESC LIMIT 200");
   return json(res,200,{reports:q.rows});
  }
  const roadModerationMatch=path.match(/^admin\/road-reports\/([0-9a-f-]+)$/i);
  if(roadModerationMatch&&method==="PATCH"){
   const expected=process.env.TALABE_ADMIN_KEY||"",provided=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
   if(!expected||!provided||!timingSafeEqual(createHash("sha256").update(expected).digest(),createHash("sha256").update(provided).digest()))return json(res,401,{error:"Unauthorized"});
   if(!["verified","rejected"].includes(body.status))return json(res,400,{error:"status must be verified or rejected"});
   const q=await pool.query("UPDATE road_reports SET status=$2 WHERE id=$1 AND expires_at>now() RETURNING id,report_type,severity,status,expires_at",[roadModerationMatch[1],body.status]);
   return q.rowCount?json(res,200,{ok:true,report:q.rows[0]}):json(res,404,{error:"Road report not found or expired"});
  }

  if(path==="auth/register"&&method==="POST"){
   const {name,phone,password,role="user",governorateId,regionId,localityId,localityName,countryCode="PS",vehicleType,licenseImageUrl,email,companyType,address}=body;
   const normalized=phone?normalizePhone(String(phone)):null;
   const normalizedEmail=email?String(email).trim().toLowerCase():null;
   if(!name?.trim()||(!normalized&&!normalizedEmail)||!password||password.length<8||!["user","driver","company"].includes(role)||countryCode!=="PS"||!governorateId||!localityId)return json(res,400,{error:"أدخل الاسم ورقم الهاتف أو البريد الإلكتروني وكلمة مرور من 8 أحرف على الأقل"});
   if(normalized&&normalized.length<8)return json(res,400,{error:"رقم الهاتف غير صحيح"});
   if(normalizedEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))return json(res,400,{error:"البريد الإلكتروني غير صحيح"});
   if(role==="driver"&&(!vehicleType||!licenseImageUrl))return json(res,400,{error:"نوع المركبة وصورة الرخصة مطلوبان للسائق"});
   const client=await pool.connect();try{await client.query("BEGIN");const loc=await client.query("SELECT id,official_code,name_ar FROM localities WHERE id=$1 AND country_code=$2 AND governorate_id=$3 AND active=true",[localityId,countryCode,governorateId]);if(!loc.rowCount){await client.query("ROLLBACK");return json(res,400,{error:"البلدة أو القرية غير صحيحة للمحافظة المحددة"});}const ins=await client.query("INSERT INTO users(name,phone,email,password_hash,role,governorate_id,region_id,country_code,locality_name,locality_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",[name.trim(),normalized,normalizedEmail,bcrypt.hashSync(password,12),role,governorateId,loc.rows[0].official_code||regionId||null,countryCode,loc.rows[0].name_ar,loc.rows[0].id]);const u=ins.rows[0];let companyId=null;if(role==="company"){const businessLat=body.latitude==null?null:Number(body.latitude),businessLng=body.longitude==null?null:Number(body.longitude);if(businessLat!==null&&(!Number.isFinite(businessLat)||Math.abs(businessLat)>90)||businessLng!==null&&(!Number.isFinite(businessLng)||Math.abs(businessLng)>180))throw new Error("Invalid business location");const c=await client.query("INSERT INTO companies(owner_id,name,type,address,phone,region_id,governorate_id,locality_id,latitude,longitude) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",[u.id,name.trim(),companyType||"other",address||null,normalized,null,governorateId,loc.rows[0].id,businessLat,businessLng]);companyId=c.rows[0].id;await client.query("INSERT INTO wallet_accounts(user_id) VALUES($1)",[u.id])}if(role==="driver"){await client.query("INSERT INTO driver_profiles(user_id,vehicle_type,license_image_url) VALUES($1,$2,$3)",[u.id,vehicleType,licenseImageUrl])}await client.query("INSERT INTO wallet_accounts(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",[u.id]);await client.query("INSERT INTO user_preferences(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",[u.id]);await client.query("COMMIT");await createSession(u.id,res);return json(res,201,{user:{...safeUser(u),companyId},ok:true})}catch(e:any){await client.query("ROLLBACK");if(e.code==="23505")return json(res,409,{error:"رقم الهاتف أو البريد الإلكتروني مستخدم بالفعل"});throw e}finally{client.release()}
  }
  if(path==="auth/login"&&method==="POST"){const identifier=String(body.identifier||body.phone||body.email||"").trim();const normalized=normalizePhone(identifier);const q=await pool.query("SELECT * FROM users WHERE is_active=true AND ((phone IS NOT NULL AND phone=$1) OR lower(email)=lower($2)) LIMIT 1",[normalized,identifier]);if(!q.rowCount||!bcrypt.compareSync(String(body.password||""),q.rows[0].password_hash))return json(res,401,{error:"رقم الهاتف أو البريد الإلكتروني أو كلمة المرور غير صحيحة"});await createSession(q.rows[0].id,res);const extra=await pool.query("SELECT COALESCE(c.id,ec.id) company_id,dp.vehicle_type,dp.license_verified,dp.is_online FROM users u LEFT JOIN companies c ON c.owner_id=u.id LEFT JOIN company_employees ce ON ce.user_id=u.id LEFT JOIN companies ec ON ec.id=ce.company_id LEFT JOIN driver_profiles dp ON dp.user_id=u.id WHERE u.id=$1",[q.rows[0].id]);return json(res,200,{ok:true,user:safeUser({...q.rows[0],...extra.rows[0]})})}
  if(path==="auth/logout"&&method==="POST"){const raw=cookie(req,cookieName);if(raw)await pool.query("DELETE FROM sessions WHERE token_hash=$1",[hash(raw)]);cookieOut(res,"",0);return json(res,200,{ok:true})}
  if(path==="auth/me"&&method==="GET"){const u=await auth(req);return u?json(res,200,{user:u}):json(res,401,{error:"Unauthorized"})}
  if(path==="locations/governorates"&&method==="GET"){
   const country=url.searchParams.get("countryCode")||"PS";
   const q=await pool.query('SELECT id,name_ar AS name,name_en AS "nameEn",sort_order AS "sortOrder" FROM governorates WHERE country_code=$1 AND active=true ORDER BY sort_order,name_ar',[country]);
   return json(res,200,{countryCode:country,governorates:q.rows});
  }
  if(path==="locations/localities"&&method==="GET"){
   const country=url.searchParams.get("countryCode")||"PS",governorate=url.searchParams.get("governorateId"),term=(url.searchParams.get("q")||"").trim();
   if(!governorate)return json(res,400,{error:"governorateId required"});
   const q=await pool.query("SELECT l.id,l.official_code AS \"officialCode\",l.name_ar AS name,l.name_en AS \"nameEn\",l.locality_type AS type FROM localities l WHERE l.country_code=$1 AND l.governorate_id=$2 AND l.active=true AND ($3='' OR l.name_ar ILIKE '%'||$3||'%' OR COALESCE(l.name_en,'') ILIKE '%'||$3||'%' OR EXISTS(SELECT 1 FROM locality_aliases a WHERE a.locality_id=l.id AND a.alias ILIKE '%'||$3||'%')) ORDER BY CASE WHEN l.name_ar ILIKE $3||'%' THEN 0 ELSE 1 END,l.name_ar LIMIT 250",[country,governorate,term]);
   return json(res,200,{localities:q.rows});
  }
  const user=await auth(req);if(!user)return json(res,401,{error:"Unauthorized"});
  if(path==="places"&&method==="GET"){
   const category=String(url.searchParams.get("category")||"").trim();
   const allowed=["restaurant","cafe","supermarket","shop","building_materials","car_parts","mechanic","pharmacy","car_dealership","clothing","electronics","other"];
   if(!allowed.includes(category))return json(res,400,{error:"قسم غير صالح"});
   const term=(url.searchParams.get("q")||"").trim(),city=(url.searchParams.get("city")||"").trim();
   const latRaw=url.searchParams.get("lat"),lngRaw=url.searchParams.get("lng"),lat=latRaw===null?NaN:Number(latRaw),lng=lngRaw===null?NaN:Number(lngRaw);
   const sql="SELECT c.id,c.name,c.type,c.address,c.phone,c.logo_url AS \"logoUrl\",c.description,c.rating,owner.locality_name AS \"localityName\",owner.governorate_id AS \"governorateId\",c.latitude,c.longitude,CASE WHEN $4::float8 IS NOT NULL AND $5::float8 IS NOT NULL AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL THEN 6371*2*asin(sqrt(LEAST(1,sin(radians(c.latitude-$4)/2)^2+cos(radians($4))*cos(radians(c.latitude))*sin(radians(c.longitude-$5)/2)^2))) ELSE NULL END AS \"distanceKm\" FROM companies c JOIN users owner ON owner.id=c.owner_id WHERE c.is_listed=true AND c.type=$1 AND ($2='' OR c.name ILIKE '%'||$2||'%' OR COALESCE(c.address,'') ILIKE '%'||$2||'%' OR COALESCE(c.description,'') ILIKE '%'||$2||'%') AND ($3='' OR owner.locality_name ILIKE '%'||$3||'%' OR EXISTS(SELECT 1 FROM localities l WHERE l.id=owner.locality_id AND (l.name_ar ILIKE '%'||$3||'%' OR COALESCE(l.name_en,'') ILIKE '%'||$3||'%'))) AND ($3<>'' OR owner.locality_id=$6 OR owner.governorate_id=$7 OR ($4::float8 IS NOT NULL AND $5::float8 IS NOT NULL AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL AND 6371*2*asin(sqrt(LEAST(1,sin(radians(c.latitude-$4)/2)^2+cos(radians($4))*cos(radians(c.latitude))*sin(radians(c.longitude-$5)/2)^2)))<=30)) ORDER BY CASE WHEN $4::float8 IS NOT NULL AND $5::float8 IS NOT NULL AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL THEN 0 ELSE 1 END,\"distanceKm\" NULLS LAST,c.rating DESC,c.name LIMIT 100";
   const q=await pool.query(sql,[category,term,city,Number.isFinite(lat)?lat:null,Number.isFinite(lng)?lng:null,user.localityId,user.governorateId]);
   return json(res,200,{places:q.rows,locationSource:Number.isFinite(lat)&&Number.isFinite(lng)?"gps":"account_locality"});
  }
  if(path==="chat/conversations"&&method==="GET"){
   if(!["user","driver"].includes(user.role))return json(res,403,{error:"الدردشة متاحة للعميل والسائق"});
   const condition=user.role==="user"?"o.customer_id=$1":"o.driver_id=$1";
   const q=await pool.query("SELECT o.id AS \"orderId\",o.status,o.address,o.updated_at AS \"updatedAt\",CASE WHEN o.customer_id=$1 THEN d.name ELSE c.name END AS \"otherName\",CASE WHEN o.customer_id=$1 THEN o.driver_id ELSE o.customer_id END AS \"otherId\",m.body AS \"lastMessage\",m.created_at AS \"lastMessageAt\" FROM orders o JOIN users c ON c.id=o.customer_id LEFT JOIN users d ON d.id=o.driver_id LEFT JOIN LATERAL (SELECT body,created_at FROM order_messages WHERE conversation_id=(SELECT id FROM order_conversations WHERE order_id=o.id) ORDER BY created_at DESC LIMIT 1) m ON true WHERE "+condition+" AND o.driver_id IS NOT NULL AND o.status<>'cancelled' ORDER BY COALESCE(m.created_at,o.updated_at) DESC LIMIT 100",[user.id]);
   return json(res,200,{conversations:q.rows});
  }
  const chatMatch=path.match(/^chat\/([0-9a-f-]+)\/messages$/i);
  if(chatMatch&&["GET","POST"].includes(method)){
   if(!["user","driver"].includes(user.role))return json(res,403,{error:"الدردشة متاحة للعميل والسائق"});
   const order=await pool.query("SELECT id,customer_id,driver_id FROM orders WHERE id=$1 AND (customer_id=$2 OR driver_id=$2)",[chatMatch[1],user.id]);
   if(!order.rowCount||!order.rows[0].driver_id)return json(res,404,{error:"محادثة الطلب غير متاحة"});
   const o=order.rows[0];
   await pool.query("INSERT INTO order_conversations(order_id,customer_id,driver_id) VALUES($1,$2,$3) ON CONFLICT(order_id) DO NOTHING",[o.id,o.customer_id,o.driver_id]);
   const conv=await pool.query("SELECT id,customer_id,driver_id FROM order_conversations WHERE order_id=$1",[o.id]);
   const conversation=conv.rows[0];
   if(method==="GET"){
    const q=await pool.query("SELECT id,sender_id AS \"senderId\",body,created_at AS \"createdAt\" FROM order_messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT 300",[conversation.id]);
    await pool.query("UPDATE order_messages SET read_at=now() WHERE conversation_id=$1 AND sender_id<>$2 AND read_at IS NULL",[conversation.id,user.id]);
    return json(res,200,{messages:q.rows,conversationId:conversation.id});
   }
   const message=String(body.message||"").trim();
   if(!message||message.length>2000)return json(res,400,{error:"اكتب رسالة من 1 إلى 2000 حرف"});
   const q=await pool.query("INSERT INTO order_messages(conversation_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,sender_id AS \"senderId\",body,created_at AS \"createdAt\"",[conversation.id,user.id,message]);
   const recipient=user.id===o.customer_id?o.driver_id:o.customer_id;
   await pool.query("UPDATE order_conversations SET updated_at=now() WHERE id=$1",[conversation.id]);
   await pool.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'رسالة جديدة',$2,jsonb_build_object('orderId',$3,'type','chat'))",[recipient,message.slice(0,140),o.id]);
   return json(res,201,{message:q.rows[0]});
  }
  if(path==="drivers/available"&&method==="GET"){const gov=url.searchParams.get("governorate")||user.governorateId,region=url.searchParams.get("region"),latRaw=url.searchParams.get("lat"),lngRaw=url.searchParams.get("lng"),lat=latRaw===null?NaN:Number(latRaw),lng=lngRaw===null?NaN:Number(lngRaw),vehicle=url.searchParams.get("vehicle");const q=await pool.query(`SELECT u.id,u.name,u.phone,dp.vehicle_type AS "vehicleType",dp.vehicle_plate AS vehicle,dp.rating,dp.total_deliveries AS "totalDeliveries",dp.total_ratings AS "totalRatings",dp.active_orders AS "activeOrders",dp.completed_today AS "completedToday",u.governorate_id AS "governorateId",dp.current_lat AS latitude,dp.current_lng AS longitude FROM driver_profiles dp JOIN users u ON u.id=dp.user_id WHERE u.is_active=true AND dp.license_verified=true AND dp.is_online=true AND dp.last_location_at>now()-interval '3 minutes' AND dp.active_orders<3 AND ($1::text IS NULL OR u.governorate_id=$1) AND ($2::text IS NULL OR u.region_id=$2) AND ($3::text IS NULL OR dp.vehicle_type=$3) ORDER BY dp.rating DESC LIMIT 100`,[gov,region,vehicle]);const drivers=q.rows.map(d=>({...d,distanceKm:Number.isFinite(lat)&&Number.isFinite(lng)&&d.latitude!=null&&d.longitude!=null?haversine(lat,lng,Number(d.latitude),Number(d.longitude)):null,fee:null,online:true})).sort((a,b)=>(a.distanceKm??999)-(b.distanceKm??999)||Number(b.rating)-Number(a.rating));return json(res,200,{drivers})}
  if(path==="drivers/presence"&&method==="PUT"){if(user.role!=="driver")return json(res,403,{error:"Driver account required"});if(typeof body.online!=="boolean")return json(res,400,{error:"online flag required"});const lat=body.latitude==null?null:Number(body.latitude),lng=body.longitude==null?null:Number(body.longitude);if(lat!==null&&(!Number.isFinite(lat)||Math.abs(lat)>90)||lng!==null&&(!Number.isFinite(lng)||Math.abs(lng)>180))return json(res,400,{error:"Invalid coordinates"});const client=await pool.connect();try{await client.query("BEGIN");await client.query("UPDATE driver_profiles SET is_online=$2,current_lat=COALESCE($3,current_lat),current_lng=COALESCE($4,current_lng),last_location_at=now(),updated_at=now() WHERE user_id=$1",[user.id,body.online,lat,lng]);await client.query("INSERT INTO delivery_presence_events(driver_id,online,latitude,longitude) VALUES($1,$2,$3,$4)",[user.id,body.online,lat,lng]);await client.query("COMMIT");return json(res,200,{ok:true})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}
  if(path==="company"&&method==="GET"){if(!["company","employee"].includes(user.role)||!user.companyId)return json(res,403,{error:"Company account required"});const c=await pool.query("SELECT * FROM companies WHERE id=$1",[user.companyId]);if(!c.rowCount)return json(res,404,{error:"Company not found"});const employees=await pool.query("SELECT COUNT(*)::int count FROM company_employees WHERE company_id=$1",[user.companyId]);const todayOrders=await pool.query("SELECT COUNT(*)::int count,COALESCE(SUM(total_amount+delivery_fee) FILTER(WHERE status='delivered'),0) revenue FROM orders WHERE company_id=$1 AND created_at::date=now()::date",[user.companyId]);return json(res,200,{company:c.rows[0],employeeCount:employees.rows[0].count,ordersToday:todayOrders.rows[0].count,revenueToday:todayOrders.rows[0].revenue})}
  if(path==="employees"&&method==="GET"){if(!["company","employee"].includes(user.role)||!user.companyId)return json(res,403,{error:"Company account required"});const q=await pool.query("SELECT u.id,u.name,u.phone,u.role,u.is_active,dp.is_online,dp.total_deliveries,dp.vehicle_type FROM company_employees ce JOIN users u ON u.id=ce.user_id LEFT JOIN driver_profiles dp ON dp.user_id=u.id WHERE ce.company_id=$1 ORDER BY ce.created_at DESC",[user.companyId]);return json(res,200,{employees:q.rows})}
  if(path==="employees"&&method==="POST"){if(user.role!=="company"||!user.companyId)return json(res,403,{error:"Company owner permission required"});const {name,phone,password,role="employee",vehicleType}=body;if(!name?.trim()||!phone||!password||password.length<8||!["employee","driver"].includes(role)||role==="driver"&&!vehicleType)return json(res,400,{error:"معلومات الموظف غير مكتملة"});const client=await pool.connect();try{await client.query("BEGIN");const owner=await client.query("SELECT governorate_id,region_id,country_code,locality_name,locality_id FROM users WHERE id=$1",[user.id]);const newUser=await client.query("INSERT INTO users(name,phone,password_hash,role,governorate_id,region_id,country_code,locality_name,locality_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,name,phone,role",[name.trim(),normalizePhone(phone),bcrypt.hashSync(password,12),role,owner.rows[0]?.governorate_id,owner.rows[0]?.region_id,owner.rows[0]?.country_code||"PS",owner.rows[0]?.locality_name,owner.rows[0]?.locality_id]);const employee=newUser.rows[0];await client.query("INSERT INTO company_employees(company_id,user_id,role) VALUES($1,$2,$3)",[user.companyId,employee.id,role]);if(role==="driver")await client.query("INSERT INTO driver_profiles(user_id,vehicle_type,company_id,is_independent) VALUES($1,$2,$3,false)",[employee.id,vehicleType,user.companyId]);await client.query("INSERT INTO wallet_accounts(user_id) VALUES($1) ON CONFLICT DO NOTHING",[employee.id]);await client.query("COMMIT");return json(res,201,{employee})}catch(e:any){await client.query("ROLLBACK");if(e.code==="23505")return json(res,409,{error:"رقم الهاتف مستخدم بالفعل"});throw e}finally{client.release()}}
  const employeeMatch=path.match(/^employees\/([0-9a-f-]+)$/i);if(employeeMatch&&method==="DELETE"){if(user.role!=="company"||!user.companyId)return json(res,403,{error:"Company owner permission required"});const id=employeeMatch[1];const client=await pool.connect();try{await client.query("BEGIN");const q=await client.query("DELETE FROM company_employees WHERE company_id=$1 AND user_id=$2 RETURNING user_id",[user.companyId,id]);if(!q.rowCount){await client.query("ROLLBACK");return json(res,404,{error:"Employee not found"})}await client.query("UPDATE driver_profiles SET company_id=NULL,is_independent=true,is_online=false WHERE user_id=$1",[id]);await client.query("UPDATE users SET is_active=false,updated_at=now() WHERE id=$1",[id]);await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);await client.query("COMMIT");return json(res,200,{ok:true})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}

  if(path==="orders"&&method==="GET"){const params:any[]=[user.id];let condition="customer_id=$1";if(user.role==="driver")condition="driver_id=$1";if((user.role==="company"||user.role==="employee")&&user.companyId){params[0]=user.companyId;condition="company_id=$1"}const q=await pool.query(`SELECT * FROM orders WHERE ${condition} ORDER BY created_at DESC LIMIT 100`,params);return json(res,200,{orders:q.rows})}
  if(path==="orders"&&method==="POST"){
   if(user.role!=="user")return json(res,403,{error:"Customer role required"});
   const {driverId,address,regionId,governorateId,destinationLat,destinationLng,localityId,localityName,countryCode=user.countryCode||"PS",notes,items=[],contactPhone}=body;
   if(!address?.trim())return json(res,400,{error:"عنوان التوصيل مطلوب"});
   const customerLat=destinationLat==null?NaN:Number(destinationLat),customerLng=destinationLng==null?NaN:Number(destinationLng);
   if(!Number.isFinite(customerLat)||!Number.isFinite(customerLng)||Math.abs(customerLat)>90||Math.abs(customerLng)>180)return json(res,400,{error:"فعّل الموقع وحدد موقع التوصيل بدقة حتى نبحث عن أقرب سائق"});
   if(!Array.isArray(items)||items.length>30||items.some((i:any)=>!i||typeof i.name!=="string"||!i.name.trim()||!Number.isFinite(Number(i.price))||Number(i.price)<0||!Number.isInteger(Number(i.quantity))||Number(i.quantity)<1||Number(i.quantity)>999))return json(res,400,{error:"قائمة الأصناف غير صحيحة (حتى 30 صنفاً)"});
   const cleanItems=items.map((i:any)=>({name:i.name.trim().slice(0,160),price:Number(i.price),quantity:Number(i.quantity)}));
   const total=cleanItems.reduce((sum:number,i:any)=>sum+i.price*i.quantity,0),fee=0;
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const targetGov=governorateId||user.governorateId||null,targetLocality=localityId||user.localityId||null;
    let targetLoc:any=null;
    if(targetLocality){
     const loc=await client.query("SELECT id,official_code,name_ar FROM localities WHERE id=$1 AND country_code=$2 AND governorate_id=$3 AND active=true",[targetLocality,countryCode,targetGov]);
     if(!loc.rowCount){await client.query("ROLLBACK");return json(res,400,{error:"بلدة أو قرية التوصيل غير صحيحة"});}
     targetLoc=loc.rows[0];
    }
    if(driverId){
     const d=await client.query("SELECT dp.user_id,dp.current_lat,dp.current_lng FROM driver_profiles dp JOIN users u ON u.id=dp.user_id WHERE dp.user_id=$1 AND u.country_code=$2 AND dp.is_online=true AND dp.license_verified=true AND dp.last_location_at>now()-interval '3 minutes' AND dp.current_lat IS NOT NULL AND dp.current_lng IS NOT NULL AND dp.active_orders<3 FOR UPDATE OF dp",[driverId,countryCode]);
     if(!d.rowCount){await client.query("ROLLBACK");return json(res,409,{error:"السائق لم يعد متاحاً أو لا يشارك موقعاً مباشراً"});}
     if(haversine(customerLat,customerLng,Number(d.rows[0].current_lat),Number(d.rows[0].current_lng))>20){await client.query("ROLLBACK");return json(res,409,{error:"السائق خارج نطاق التوزيع البالغ 20 كم"});}
    }
    const q=await client.query("INSERT INTO orders(customer_id,driver_id,status,items,total_amount,delivery_fee,address,region_id,governorate_id,country_code,locality_name,destination_lat,destination_lng,notes,contact_phone,locality_id) VALUES($1,$2,'pending',$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *",
     [user.id,driverId||null,JSON.stringify(cleanItems),total,fee,address,targetLoc?.official_code||regionId||null,targetGov,countryCode,targetLoc?.name_ar||localityName||user.localityName||null,customerLat,customerLng,notes||null,contactPhone||user.phone,targetLoc?.id||null]);
    if(driverId){
     await client.query("UPDATE orders SET dispatch_status='assigned' WHERE id=$1",[q.rows[0].id]);
     await client.query("UPDATE driver_profiles SET active_orders=active_orders+1 WHERE user_id=$1",[driverId]);
     await client.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'طلب توصيل جديد','لديك طلب توصيل جديد',jsonb_build_object('orderId',$2))",[driverId,q.rows[0].id]);
    }else{
     const candidateRows=await client.query("SELECT dp.user_id,dp.current_lat,dp.current_lng,dp.active_orders,dp.rating,dp.preferred_locality_id,du.locality_id,du.governorate_id FROM driver_profiles dp JOIN users du ON du.id=dp.user_id WHERE du.is_active=true AND du.country_code=$1 AND dp.is_online=true AND dp.license_verified=true AND dp.last_location_at>now()-interval '3 minutes' AND dp.current_lat IS NOT NULL AND dp.current_lng IS NOT NULL AND dp.active_orders<3",[countryCode]);
     const eligible=candidateRows.rows.map((d:any)=>({...d,distance_km:haversine(customerLat,customerLng,Number(d.current_lat),Number(d.current_lng))}))
      .filter((d:any)=>d.distance_km<=20)
      .sort((a:any,b:any)=>a.distance_km-b.distance_km)
      .slice(0,40);
     const routing=await roadMatrix(eligible,customerLat,customerLng);
     for(const d of eligible){const route=routing.routes.get(String(d.user_id));d.route_duration_seconds=route?.duration_seconds??null;d.route_distance_km=route?.distance_km??null;d.routing_provider=route?.provider??"haversine";}
     eligible.sort((a:any,b:any)=>(a.route_duration_seconds??Number.POSITIVE_INFINITY)-(b.route_duration_seconds??Number.POSITIVE_INFINITY)||a.distance_km-b.distance_km||Number(a.active_orders)-Number(b.active_orders)||Number(b.rating||0)-Number(a.rating||0));
     const radius=[3,5,10,20].find((r:number)=>eligible.filter((d:any)=>d.distance_km<=r).length>=5)||20;
     const selected=eligible.filter((d:any)=>d.distance_km<=radius).slice(0,10);
     await client.query("UPDATE orders SET dispatch_radius_km=$2,dispatch_tier_km=$2,dispatch_candidates_count=$3,dispatch_status=$4,routing_provider=$5 WHERE id=$1",[q.rows[0].id,radius,selected.length,selected.length?"offered":"no_driver_within_20km",routing.provider]);
     for(let i=0;i<selected.length;i++){
      const candidate=selected[i],rank=i+1,score=100-(candidate.route_duration_seconds??candidate.distance_km*240)/60*0.4-candidate.distance_km*2-Number(candidate.active_orders)*12+Number(candidate.rating||0)*3;
      const factors={distanceKm:Number(candidate.distance_km.toFixed(3)),routeDistanceKm:candidate.route_distance_km,routeDurationSeconds:candidate.route_duration_seconds,routingProvider:candidate.routing_provider,radiusKm:radius,liveLocation:true,sameLocality:(candidate.preferred_locality_id||candidate.locality_id)===targetLoc?.id,sameGovernorate:candidate.governorate_id===targetGov,activeOrders:Number(candidate.active_orders),rankingPriority:routing.provider==="osrm"?"route_eta_then_live_distance_then_workload":"live_distance_then_workload_then_rating"};
      await client.query("INSERT INTO dispatch_decisions(order_id,driver_id,rank,score,distance_km,radius_km,factors,route_distance_km,route_duration_seconds,routing_provider) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) ON CONFLICT(order_id,driver_id) DO UPDATE SET rank=EXCLUDED.rank,score=EXCLUDED.score,distance_km=EXCLUDED.distance_km,radius_km=EXCLUDED.radius_km,factors=EXCLUDED.factors,route_distance_km=EXCLUDED.route_distance_km,route_duration_seconds=EXCLUDED.route_duration_seconds,routing_provider=EXCLUDED.routing_provider,created_at=now()",
       [q.rows[0].id,candidate.user_id,rank,score,candidate.distance_km,radius,JSON.stringify(factors),candidate.route_distance_km,candidate.route_duration_seconds,candidate.routing_provider]);
      await client.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'طلب توصيل متاح','يوجد طلب جديد ضمن نطاقك القريب',jsonb_build_object('orderId',$2,'distanceKm',$3,'radiusKm',$4,'rank',$5,'routeEtaSeconds',$6))",
       [candidate.user_id,q.rows[0].id,candidate.distance_km,radius,rank,candidate.route_duration_seconds]);
     }
    }
    const dispatch=await client.query("SELECT dispatch_radius_km,dispatch_candidates_count,dispatch_status FROM orders WHERE id=$1",[q.rows[0].id]);
    await client.query("COMMIT");
    return json(res,201,{ok:true,order:{...q.rows[0],...dispatch.rows[0]},dispatch:{radiusKm:dispatch.rows[0]?.dispatch_radius_km??null,candidates:dispatch.rows[0]?.dispatch_candidates_count??0,status:dispatch.rows[0]?.dispatch_status??(driverId?"assigned":"waiting")}});
   }catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}
  }
  const statusMatch=path.match(/^orders\/([0-9a-f-]+)\/status$/i);if(statusMatch&&method==="PATCH"){const orderId=statusMatch[1],status=body.status;if(!statuses.includes(status))return json(res,400,{error:"Invalid status"});const q=await pool.query("SELECT * FROM orders WHERE id=$1",[orderId]);if(!q.rowCount)return json(res,404,{error:"Order not found"});const o=q.rows[0];if(user.role==="driver"&&o.driver_id!==user.id||user.role==="user"&&o.customer_id!==user.id||!['driver','user'].includes(user.role))return json(res,403,{error:"Forbidden"});if(user.role==="driver"&&!["accepted","picked_up","on_the_way","delivered","cancelled"].includes(status)||user.role==="user"&&status!=="cancelled")return json(res,403,{error:"Invalid role/status"});if(o.status==="delivered"||o.status==="cancelled")return json(res,409,{error:"Order already closed"});const transitions:any={pending:['accepted','cancelled'],accepted:['picked_up','cancelled'],picked_up:['on_the_way','cancelled'],on_the_way:['delivered','cancelled']};if(!transitions[o.status]?.includes(status))return json(res,409,{error:"Invalid order transition"});if((status==="delivered"||status==="cancelled")&&o.driver_id)await pool.query("UPDATE driver_profiles SET active_orders=GREATEST(0,active_orders-1) WHERE user_id=$1",[o.driver_id]);const updated=await pool.query("UPDATE orders SET status=$2,updated_at=now(),accepted_at=CASE WHEN $2='accepted' THEN now() ELSE accepted_at END,delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END WHERE id=$1 RETURNING *",[orderId,status]);await pool.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,$2,$3,jsonb_build_object('orderId',$4,'status',$5))",[o.customer_id,"تحديث الطلب",status,orderId]);return json(res,200,{ok:true,order:updated.rows[0]})}
  if(path==="addresses"&&method==="GET"){const q=await pool.query("SELECT * FROM saved_addresses WHERE user_id=$1 ORDER BY is_default DESC,created_at DESC",[user.id]);return json(res,200,{addresses:q.rows})}
  if(path==="addresses"&&method==="POST"){if(!body.label?.trim()||!body.details?.trim())return json(res,400,{error:"عنوان مطلوب"});const client=await pool.connect();try{await client.query("BEGIN");if(body.isDefault)await client.query("UPDATE saved_addresses SET is_default=false WHERE user_id=$1",[user.id]);const q=await client.query("INSERT INTO saved_addresses(user_id,label,details,address_type,is_default,latitude,longitude) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[user.id,body.label.trim(),body.details.trim(),body.type||"other",Boolean(body.isDefault),body.latitude??null,body.longitude??null]);await client.query("COMMIT");return json(res,201,{address:q.rows[0]})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}
  const addressMatch=path.match(/^addresses\/([0-9a-f-]+)$/i);if(addressMatch&&["PATCH","DELETE"].includes(method)){const id=addressMatch[1];if(method==="DELETE"){const client=await pool.connect();try{await client.query("BEGIN");const prior=await client.query("SELECT is_default FROM saved_addresses WHERE id=$1 AND user_id=$2",[id,user.id]);if(!prior.rowCount){await client.query("ROLLBACK");return json(res,404,{error:"Address not found"})}await client.query("DELETE FROM saved_addresses WHERE id=$1 AND user_id=$2",[id,user.id]);if(prior.rows[0].is_default)await client.query("UPDATE saved_addresses SET is_default=true WHERE id=(SELECT id FROM saved_addresses WHERE user_id=$1 ORDER BY created_at ASC LIMIT 1)",[user.id]);await client.query("COMMIT");return json(res,200,{ok:true})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}const client=await pool.connect();try{await client.query("BEGIN");const prior=await client.query("SELECT id FROM saved_addresses WHERE id=$1 AND user_id=$2",[id,user.id]);if(!prior.rowCount){await client.query("ROLLBACK");return json(res,404,{error:"Address not found"})}if(body.isDefault===true)await client.query("UPDATE saved_addresses SET is_default=false WHERE user_id=$1",[user.id]);const q=await client.query("UPDATE saved_addresses SET label=COALESCE($3,label),details=COALESCE($4,details),address_type=COALESCE($5,address_type),is_default=COALESCE($6,is_default),latitude=COALESCE($7,latitude),longitude=COALESCE($8,longitude) WHERE id=$1 AND user_id=$2 RETURNING *",[id,user.id,body.label,body.details,body.type,body.isDefault,body.latitude,body.longitude]);await client.query("COMMIT");return q.rowCount?json(res,200,{address:q.rows[0]}):json(res,404,{error:"Address not found"})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}
  if(path==="notifications"&&method==="GET"){const q=await pool.query("SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",[user.id]);return json(res,200,{notifications:q.rows})}
  if(path==="notifications/read"&&method==="PATCH"){await pool.query("UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2",[body.id,user.id]);return json(res,200,{ok:true})}
  if(path==="notifications/preferences"&&method==="GET"){const q=await pool.query("SELECT * FROM user_preferences WHERE user_id=$1",[user.id]);return json(res,200,{preferences:q.rows[0]||{language:"ar",appearance:"light",haptics:true,profile_visible:true,show_phone:false,show_activity:true,login_alerts:true,notify_orders:true,notify_promotions:false,notify_messages:true,push_enabled:false}})}
  if(path==="notifications/preferences"&&method==="PATCH"){const fields:Record<string,any[]>={language:["ar","en"],appearance:["light","system"],haptics:[true,false],profileVisible:[true,false],showPhone:[true,false],showActivity:[true,false],loginAlerts:[true,false],orders:[true,false],promotions:[true,false],messages:[true,false],push:[true,false]};for(const [key,allowed] of Object.entries(fields))if(body[key]!==undefined&&!allowed.includes(body[key]))return json(res,400,{error:"Invalid preference"});const q=await pool.query("INSERT INTO user_preferences(user_id,language,appearance,haptics,profile_visible,show_phone,show_activity,login_alerts,notify_orders,notify_promotions,notify_messages,push_enabled) VALUES($1,COALESCE($2,'ar'),COALESCE($3,'light'),COALESCE($4,true),COALESCE($5,true),COALESCE($6,false),COALESCE($7,true),COALESCE($8,true),COALESCE($9,true),COALESCE($10,false),COALESCE($11,true),COALESCE($12,false)) ON CONFLICT(user_id) DO UPDATE SET language=COALESCE($2,user_preferences.language),appearance=COALESCE($3,user_preferences.appearance),haptics=COALESCE($4,user_preferences.haptics),profile_visible=COALESCE($5,user_preferences.profile_visible),show_phone=COALESCE($6,user_preferences.show_phone),show_activity=COALESCE($7,user_preferences.show_activity),login_alerts=COALESCE($8,user_preferences.login_alerts),notify_orders=COALESCE($9,user_preferences.notify_orders),notify_promotions=COALESCE($10,user_preferences.notify_promotions),notify_messages=COALESCE($11,user_preferences.notify_messages),push_enabled=COALESCE($12,user_preferences.push_enabled),updated_at=now() RETURNING *",[user.id,body.language,body.appearance,body.haptics,body.profileVisible,body.showPhone,body.showActivity,body.loginAlerts,body.orders,body.promotions,body.messages,body.push]);return json(res,200,{preferences:q.rows[0]})}
  if(path==="payment-methods"&&method==="GET"){const q=await pool.query("SELECT id,type,label,details,created_at FROM payment_methods WHERE user_id=$1 ORDER BY created_at DESC",[user.id]);return json(res,200,{methods:q.rows})}
  if(path==="payment-methods"&&method==="POST"){const digits=String(body.number||"").replace(/\\D/g,"");if(digits.length<12||digits.length>19||!body.holder?.trim()||!body.expiry||!body.brand)return json(res,400,{error:"بيانات البطاقة التجريبية غير صحيحة"});const q=await pool.query("INSERT INTO payment_methods(user_id,type,label,details) VALUES($1,'card',$2,$3::jsonb) RETURNING id,type,label,details,created_at",[user.id,`${body.brand} •••• ${digits.slice(-4)}`,JSON.stringify({holder:body.holder.trim(),expiry:body.expiry,last4:digits.slice(-4)})]);return json(res,201,{method:q.rows[0]})}
  const paymentMatch=path.match(/^payment-methods\/([0-9a-f-]+)$/i);if(paymentMatch&&method==="DELETE"){await pool.query("DELETE FROM payment_methods WHERE id=$1 AND user_id=$2",[paymentMatch[1],user.id]);return json(res,200,{ok:true})}
  if(path==="wallet"&&method==="GET"){const a=await pool.query("SELECT * FROM wallet_accounts WHERE user_id=$1",[user.id]);const tx=await pool.query("SELECT * FROM wallet_transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",[user.id]);return json(res,200,{account:a.rows[0]||{balance:0,currency:"ILS"},transactions:tx.rows})}
  if(path==="ratings"&&method==="GET"){const targetId=url.searchParams.get("targetId");if(!targetId)return json(res,400,{error:"targetId required"});const q=await pool.query("SELECT r.*,u.name AS rater_name FROM ratings r JOIN users u ON u.id=r.rater_id WHERE r.target_id=$1 ORDER BY r.created_at DESC LIMIT 100",[targetId]);return json(res,200,{ratings:q.rows})}
  if(path==="ratings"&&method==="POST"){const {targetId,targetType,stars,comment}=body;if(!["driver","company"].includes(targetType)||!Number.isInteger(stars)||stars<1||stars>5)return json(res,400,{error:"Rating invalid"});const q=await pool.query("INSERT INTO ratings(rater_id,target_id,target_type,stars,comment) VALUES($1,$2,$3,$4,$5) ON CONFLICT(rater_id,target_id,target_type) DO UPDATE SET stars=EXCLUDED.stars,comment=EXCLUDED.comment,created_at=now() RETURNING *",[user.id,targetId,targetType,stars,comment||null]);const agg=await pool.query("SELECT AVG(stars)::numeric(3,2) avg_rating,COUNT(*)::int total FROM ratings WHERE target_id=$1 AND target_type=$2",[targetId,targetType]);if(targetType==="driver")await pool.query("UPDATE driver_profiles SET rating=$2,total_ratings=$3 WHERE user_id=$1",[targetId,agg.rows[0].avg_rating,agg.rows[0].total]);else await pool.query("UPDATE companies SET rating=$2,total_ratings=$3 WHERE owner_id=$1",[targetId,agg.rows[0].avg_rating,agg.rows[0].total]);return json(res,201,{rating:q.rows[0]})}
  if(path==="follows"&&method==="GET"){const q=await pool.query("SELECT u.id,u.name,u.role,dp.vehicle_type,dp.rating,dp.total_deliveries,c.name company_name FROM follows f JOIN users u ON u.id=f.followed_id LEFT JOIN driver_profiles dp ON dp.user_id=u.id LEFT JOIN companies c ON c.owner_id=u.id WHERE f.follower_id=$1 ORDER BY f.created_at DESC",[user.id]);return json(res,200,{following:q.rows.map(x=>x.id),profiles:q.rows})}
  if(path==="follows"&&method==="POST"){if(body.id===user.id)return json(res,400,{error:"Cannot follow yourself"});await pool.query("INSERT INTO follows(follower_id,followed_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[user.id,body.id]);return json(res,200,{ok:true})}
  if(path==="follows"&&method==="DELETE"){await pool.query("DELETE FROM follows WHERE follower_id=$1 AND followed_id=$2",[user.id,body.id]);return json(res,200,{ok:true})}
  if(path==="profile"&&method==="PATCH"){const q=await pool.query("UPDATE users SET name=COALESCE($2,name),governorate_id=COALESCE($3,governorate_id),region_id=COALESCE($4,region_id),updated_at=now() WHERE id=$1 RETURNING *",[user.id,body.name,body.governorateId,body.regionId]);return json(res,200,{user:safeUser(q.rows[0])})}
  if(path==="profile/password"&&method==="PATCH"){
   const current=String(body.currentPassword||""),next=String(body.newPassword||"");
   if(next.length<8)return json(res,400,{error:"كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل"});
   const q=await pool.query("SELECT password_hash FROM users WHERE id=$1",[user.id]);
   if(!q.rowCount||!bcrypt.compareSync(current,q.rows[0].password_hash))return json(res,400,{error:"كلمة المرور الحالية غير صحيحة"});
   await pool.query("UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1",[user.id,bcrypt.hashSync(next,12)]);
   return json(res,200,{ok:true});
  }

  // Live dispatch: drivers can discover and atomically claim unassigned orders.
  if(path==="orders/open"&&method==="GET"){
   if(user.role!=="driver"||user.licenseVerified!==true||user.online!==true)return json(res,403,{error:"سائق موثق ومتصل مطلوب"});
   const q=await pool.query(`SELECT o.id,o.address,o.region_id,o.governorate_id,o.locality_id,o.locality_name,o.destination_lat,o.destination_lng,o.items,o.total_amount,o.delivery_fee,o.notes,o.created_at,o.dispatch_radius_km,dd.distance_km,dd.route_distance_km,dd.route_duration_seconds,dd.routing_provider,u.name AS customer_name
    FROM orders o JOIN users u ON u.id=o.customer_id
    JOIN dispatch_decisions dd ON dd.order_id=o.id AND dd.driver_id=$3
    JOIN driver_profiles dp ON dp.user_id=$3
    WHERE o.status='pending' AND o.driver_id IS NULL AND o.country_code=$4
      AND dp.last_location_at>now()-interval '3 minutes'
      AND o.created_at<=dd.created_at
      AND 6371*2*asin(sqrt(LEAST(1,sin(radians(dp.current_lat-o.destination_lat)/2)^2+cos(radians(o.destination_lat))*cos(radians(dp.current_lat))*sin(radians(dp.current_lng-o.destination_lng)/2)^2)))<=o.dispatch_radius_km
    ORDER BY dd.rank ASC,dd.distance_km ASC,o.created_at ASC LIMIT 100`,[user.governorateId,user.regionId,user.id,user.countryCode||'PS']);
   return json(res,200,{orders:q.rows});
  }
  const claimMatch=path.match(/^orders\/([0-9a-f-]+)\/claim$/i);
  if(claimMatch&&method==="POST"){
   if(user.role!=="driver"||user.licenseVerified!==true||user.online!==true)return json(res,403,{error:"سائق موثق ومتصل مطلوب"});
   const client=await pool.connect();try{await client.query("BEGIN");
    const eligible=await client.query("SELECT dp.user_id,dp.current_lat,dp.current_lng,o.destination_lat,o.destination_lng,o.dispatch_radius_km FROM driver_profiles dp JOIN orders o ON o.id=$2 JOIN dispatch_decisions dd ON dd.order_id=o.id AND dd.driver_id=dp.user_id WHERE dp.user_id=$1 AND dp.is_online=true AND dp.license_verified=true AND dp.active_orders<3 AND dp.last_location_at>now()-interval '3 minutes' AND dp.current_lat IS NOT NULL AND dp.current_lng IS NOT NULL AND o.status='pending' AND o.driver_id IS NULL AND o.country_code=$3 FOR UPDATE OF dp,o",[user.id,claimMatch[1],user.countryCode||"PS"]);
    if(!eligible.rowCount){await client.query("ROLLBACK");return json(res,403,{error:"هذا الطلب غير موجّه إليك أو أن موقعك المباشر غير متاح"});}
    const currentDistance=haversine(Number(eligible.rows[0].destination_lat),Number(eligible.rows[0].destination_lng),Number(eligible.rows[0].current_lat),Number(eligible.rows[0].current_lng));
    if(currentDistance>Number(eligible.rows[0].dispatch_radius_km||0)){await client.query("ROLLBACK");return json(res,409,{error:"أصبحت خارج نطاق هذا الطلب؛ لن نسمح بقبوله من مسافة بعيدة"});}
    const q=await client.query("UPDATE orders SET driver_id=$2,status='accepted',dispatch_status='assigned',accepted_at=now(),updated_at=now() WHERE id=$1 AND status='pending' AND driver_id IS NULL AND country_code=$3 RETURNING *",[claimMatch[1],user.id,user.countryCode||"PS"]);
    if(!q.rowCount){await client.query("ROLLBACK");return json(res,409,{error:"تم استلام الطلب من سائق آخر أو لم يعد متاحاً"});}
    await client.query("UPDATE driver_profiles SET active_orders=active_orders+1 WHERE user_id=$1",[user.id]);
    await client.query("INSERT INTO notifications(user_id,title,body,data) VALUES($1,'تم قبول طلبك','وافق سائق على طلب التوصيل',jsonb_build_object('orderId',$2,'status','accepted'))",[q.rows[0].customer_id,q.rows[0].id]);
    await client.query("COMMIT");return json(res,200,{ok:true,order:q.rows[0]});
   }catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}
  }
  if(path==="drivers/location"&&method==="PUT"){
   if(user.role!=="driver")return json(res,403,{error:"Driver account required"});
   const lat=Number(body.latitude),lng=Number(body.longitude);
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return json(res,400,{error:"Valid latitude and longitude required"});
   const q=await pool.query("UPDATE driver_profiles SET current_lat=$2,current_lng=$3,last_location_at=now(),updated_at=now() WHERE user_id=$1 AND is_online=true AND license_verified=true RETURNING user_id",[user.id,lat,lng]);
   if(!q.rowCount)return json(res,409,{error:"يجب تفعيل استقبال الطلبات وتوثيق الرخصة أولاً"});
   await pool.query("INSERT INTO delivery_presence_events(driver_id,online,latitude,longitude) VALUES($1,true,$2,$3)",[user.id,lat,lng]);
   return json(res,200,{ok:true,recordedAt:new Date().toISOString()});
  }
  if(path==="road-reports"&&method==="GET"){
   const lat=Number(url.searchParams.get("lat")),lng=Number(url.searchParams.get("lng")),radius=Math.min(20,Math.max(1,Number(url.searchParams.get("radius")||10)));
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return json(res,400,{error:"Valid map coordinates required"});
   const q=await pool.query("SELECT id,report_type,severity,latitude,longitude,description,expires_at,created_at FROM road_reports WHERE status='verified' AND expires_at>now() AND 6371*2*asin(sqrt(LEAST(1,sin(radians(latitude-$1)/2)^2+cos(radians($1))*cos(radians(latitude))*sin(radians(longitude-$2)/2)^2)))<=$3 ORDER BY severity DESC,created_at DESC LIMIT 200",[lat,lng,radius]);
   return json(res,200,{reports:q.rows});
  }
  if(path==="road-reports"&&method==="POST"){
   if(user.role!=="driver")return json(res,403,{error:"Driver account required"});
   const type=String(body.type||""),lat=Number(body.latitude),lng=Number(body.longitude),severity=Number(body.severity||1);
   if(!["closure","congestion","checkpoint","hazard"].includes(type)||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||!Number.isInteger(severity)||severity<1||severity>3)return json(res,400,{error:"نوع البلاغ أو الموقع أو مستوى الخطورة غير صحيح"});
   const q=await pool.query("INSERT INTO road_reports(reporter_id,report_type,severity,latitude,longitude,description,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+CASE WHEN $2='closure' THEN interval '3 hours' WHEN $2='checkpoint' THEN interval '90 minutes' ELSE interval '60 minutes' END) RETURNING id,report_type,severity,status,expires_at",[user.id,type,severity,lat,lng,String(body.description||"").trim().slice(0,300)||null]);
   return json(res,201,{ok:true,report:q.rows[0],message:"وصل البلاغ للمراجعة، ولن يظهر للآخرين قبل التحقق منه"});
  }
  const trackingMatch=path.match(/^orders\/([0-9a-f-]+)\/tracking$/i);
  if(trackingMatch&&method==="GET"){
   const q=await pool.query("SELECT o.id,o.customer_id,o.driver_id,o.status,o.address,o.destination_lat,o.destination_lng,o.updated_at,u.name AS driver_name,dp.current_lat AS driver_latitude,dp.current_lng AS driver_longitude,dp.last_location_at FROM orders o LEFT JOIN users u ON u.id=o.driver_id LEFT JOIN driver_profiles dp ON dp.user_id=o.driver_id WHERE o.id=$1 AND (o.customer_id=$2 OR o.driver_id=$2 OR o.company_id=$3)",[trackingMatch[1],user.id,user.companyId]);
   if(!q.rowCount)return json(res,404,{error:"Order not found"});
   return json(res,200,{tracking:q.rows[0]});
  }
  const employeeUpdate=path.match(/^employees\/([0-9a-f-]+)$/i);
  if(employeeUpdate&&method==="PATCH"){
   if(user.role!=="company"||!user.companyId)return json(res,403,{error:"Company owner permission required"});
   if(typeof body.active!=="boolean")return json(res,400,{error:"active boolean required"});
   const q=await pool.query("UPDATE users u SET is_active=$3,updated_at=now() FROM company_employees ce WHERE ce.company_id=$1 AND ce.user_id=$2 AND u.id=ce.user_id RETURNING u.id,u.name,u.phone,u.role,u.is_active",[user.companyId,employeeUpdate[1],body.active]);
   if(!q.rowCount)return json(res,404,{error:"Employee not found"});
   if(!body.active)await pool.query("UPDATE driver_profiles SET is_online=false WHERE user_id=$1",[employeeUpdate[1]]);
   return json(res,200,{employee:q.rows[0]});
  }
  return json(res,404,{error:"API route not found"});
 }catch(e){console.error("Talabe API error",e);return json(res,500,{error:"Server error"})}
}
