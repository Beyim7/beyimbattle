export async function allRows<T>(read: (from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown;count:number|null}>, pageSize = 500) {
  const rows:T[]=[];
  for (;;) {
    const {data,error,count}=await read(rows.length, rows.length + pageSize - 1);
    if(error || !data || count === null || (!data.length && rows.length<count)) throw new Error("Could not load all records");
    rows.push(...data);
    if(rows.length>=count) return {data:rows,error:null};
  }
}
