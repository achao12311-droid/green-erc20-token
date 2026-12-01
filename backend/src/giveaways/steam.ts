const TRADE_HOST = "steamcommunity.com";

export function steamTradeUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== TRADE_HOST) return null;
  if (url.pathname !== "/tradeoffer/new" && url.pathname !== "/tradeoffer/new/") return null;
  const partner = url.searchParams.get("partner") || "";
  const token = url.searchParams.get("token") || "";
  if (!/^[1-9]\d{0,15}$/.test(partner)) return null;
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(token)) return null;
  return "https://steamcommunity.com/tradeoffer/new/?partner=" + partner + "&token=" + token;
}
