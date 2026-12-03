import type { Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import { jwtVerify } from "jose";
import { COOKIE_NAME } from "../shared/const";
import { getUserByOpenId } from "./db";
import { communityRequestToken, isVerifiedAdmin, requireCommunitySession, verifyCommunityToken } from "./community-auth";
import type { TrpcContext } from "./_core/context";

export type PrivateAudioAuthorization = { headers: Record<string, string>; expiresAt?: number };

/** No SDK authenticateRequest: that helper synchronizes users and writes lastSignedIn.
 * Return ONLY the credential that actually authorized this request. Later playback
 * must not fall back to a different Community/OAuth/Admin session captured alongside it.
 */
export async function authorizePrivateAudio(req: Request, res: Response): Promise<PrivateAudioAuthorization> {
  const ctx: TrpcContext = { req, res, user: null };
  for (const name of ["x-rauh-admin-token", "authorization"] as const) {
    const value = req.headers[name];
    if (typeof value !== "string") continue;
    const headers = { [name]: value };
    const adminReq = Object.assign(Object.create(req), { headers }) as Request;
    if (isVerifiedAdmin({ ...ctx, req: adminReq })) {
      // Decode only AFTER cryptographic verification. The Admin verifier already
      // enforces exp, rotation and logout; preserve its deadline for open streams.
      const token = name === "authorization" ? value.replace(/^Bearer\s+/i, "") : value;
      const { exp } = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
      if (!Number.isFinite(exp) || exp <= Date.now()) throw new Error("Unauthorized");
      return { headers, expiresAt: exp };
    }
  }
  try {
    await requireCommunitySession(ctx);
    const token = communityRequestToken(ctx);
    // Also check expiry/logout after the asynchronous DB read.
    const claims = verifyCommunityToken(token);
    if (!claims) throw new Error("Unauthorized");
    return { headers: { "x-community-token": token }, expiresAt: claims.exp };
  } catch { /* independently verify OAuth admin below */ }
  const secret = process.env.JWT_SECRET;
  const bearer = typeof req.headers.authorization === "string" ? /^Bearer\s+(.+)$/i.exec(req.headers.authorization)?.[1] : undefined;
  const cookie = typeof req.headers.cookie === "string" ? parseCookie(req.headers.cookie)[COOKIE_NAME] : undefined;
  const token = bearer || cookie;
  if (!secret || secret.length < 32 || !token || token.length > 4096) throw new Error("Unauthorized");
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    if (typeof payload.openId !== "string" || !payload.openId || typeof payload.appId !== "string" || !payload.appId ||
        typeof payload.exp !== "number" || !Number.isFinite(payload.exp) ||
        (process.env.VITE_APP_ID && payload.appId !== process.env.VITE_APP_ID)) throw new Error("Unauthorized");
    const user = await getUserByOpenId(payload.openId);
    const expiresAt = payload.exp * 1000;
    if (user?.role !== "admin" || expiresAt <= Date.now()) throw new Error("Unauthorized");
    return { headers: { authorization: `Bearer ${token}` }, expiresAt };
  } catch { throw new Error("Unauthorized"); }
}
