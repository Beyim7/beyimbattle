import {requireAdminContext} from "@/lib/auth";
import {createClient} from "@/lib/supabase/server";
import {getSignedStorageUrl} from "@/lib/storage";
export async function GET(request:Request){
  await requireAdminContext();
  const id=new URL(request.url).searchParams.get("id");
  if (!id) return new Response("Missing request",{status:400});
  const db=await createClient();
  const {data,error}=await db.from("deposit_requests").select("receipt_path").eq("id",id).single();
  const url=!error && data?.receipt_path && await getSignedStorageUrl("payment-receipts",data.receipt_path,120);
  return url ? new Response(null,{status:302,headers:{Location:url,"Cache-Control":"private, no-store"}}) : new Response("Receipt unavailable",{status:404});
}
