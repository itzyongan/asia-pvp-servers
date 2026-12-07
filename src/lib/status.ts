async function getJson(url: string, ms: number){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try{
    const r = await fetch(url, {signal: ctl.signal, cache: "no-store"});
    if(!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
const num = (v: any) => Number.isFinite(v) ? v : 0;
const dataIcon = (i: any) => typeof i === "string" && i.startsWith("data:image/") ? i : null;
const SOURCES = [
  (ip: string) => getJson(`https://api.mcstatus.io/v2/status/java/${encodeURIComponent(ip)}?query=false&timeout=4`, 7000),
  (ip: string) => getJson(`https://api.mcsrvstat.us/3/${encodeURIComponent(ip)}`, 9000)
];
function toStatus(d: any){
  const expiry = num(d.expires_at ?? d.debug?.cacheexpire);
  const expiresAt = expiry < 1e12 ? expiry * 1000 : expiry;
  return {online: !!d.online, players: num(d.players?.online), icon: dataIcon(d.icon), expiresAt};
}

export async function lookup(ip: string){
  let offline: ReturnType<typeof toStatus> | null = null;
  try {
    return await Promise.any(SOURCES.map(async source => {
      const data = await source(ip);
      if(typeof data.online !== "boolean") throw new Error("Invalid status");
      const status = toStatus(data);
      if(status.online) return status;
      offline ??= status;
      throw new Error("Offline");
    }));
  } catch {
    return offline;
  }
}