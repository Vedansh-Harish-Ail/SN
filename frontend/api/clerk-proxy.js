export const config = {
  runtime: "edge",
};

export default async function handler(request) {
  const url = new URL(request.url);
  const clerkPath = url.searchParams.get("__clerk_path") || url.searchParams.get("path") || "";
  url.searchParams.delete("__clerk_path");
  url.searchParams.delete("path");

  const query = url.searchParams.toString();
  const normalizedPath = clerkPath.startsWith("/") ? clerkPath : `/${clerkPath}`;
  const targetUrl = `https://frontend-api.clerk.dev${normalizedPath}${query ? `?${query}` : ""}`;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  headers.set("Clerk-Proxy-Url", `https://${url.host}/__clerk`);
  if (process.env.CLERK_SECRET_KEY) {
    headers.set("Clerk-Secret-Key", process.env.CLERK_SECRET_KEY);
  }
  const clientIp =
    request.headers.get("x-forwarded-for") ||
    request.headers.get("x-real-ip") ||
    "";
  if (clientIp) {
    headers.set("X-Forwarded-For", clientIp);
  }

  const init = {
    method: request.method,
    headers,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  return fetch(targetUrl, init);
}
