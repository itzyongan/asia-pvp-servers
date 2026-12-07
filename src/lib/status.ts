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
  (ip: string) => getJson(`https://api.mcsrvstat.us/3/${encodeURIComponent(ip)}`, 9000),
  async (ip: string) => {
    const [host, port] = ip.split(":");
    const address = encodeURIComponent(host) + (port ? "/" + encodeURIComponent(port) : "");
    const data = await getJson(`https://api.minetools.eu/ping/${address}`, 4000);
    if (!Number.isFinite(data.players?.online)) throw new Error("Missing MineTools count");
    return {online: true, players: data.players, icon: data.favicon};
  }
];

// Each MCAPI service requests at most one call per client per minute.
const menuProviders = ["mcapi.org", "mcapi.us"].map(domain => {
  let nextRequest = 0;
  return async (ip: string) => {
    if (Date.now() < nextRequest) throw new Error("Provider cooldown");
    nextRequest = Date.now() + 60000;
    const [host, port] = ip.split(":");
    const query = new URLSearchParams({ip: host});
    if (port) query.set("port", port);
    const data = await getJson(`https://${domain}/server/status?${query}`, 4000);
    if (data.error || !Number.isFinite(data.players?.now)) throw new Error("Invalid MCAPI response");
    return {online: data.online, players: {online: data.players.now}, icon: data.favicon};
  };
});
function toStatus(d: any){
  const expiry = num(d.expires_at ?? d.debug?.cacheexpire);
  const expiresAt = expiry < 1e12 ? expiry * 1000 : expiry;
  return {online: !!d.online, players: num(d.players?.online), icon: dataIcon(d.icon), expiresAt};
}

export async function lookup(ip: string, menu = false){
  let offline: ReturnType<typeof toStatus> | null = null;
  try {
    const sources = menu ? [...SOURCES, ...menuProviders] : SOURCES;
    return await Promise.any(sources.map(async source => {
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
