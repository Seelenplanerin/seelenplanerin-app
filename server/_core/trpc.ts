import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "../../shared/const.js";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { isVerifiedAdmin } from "../community-auth";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const { stack: _stack, ...data } = shape.data;
    return { ...shape, message: error.code === "INTERNAL_SERVER_ERROR" ? "Die Anfrage kann derzeit nicht sicher verarbeitet werden." : shape.message, data };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure.use(({ ctx, next }) => {
  ctx.res.setHeader?.("Cache-Control", "private, no-store");
  ctx.res.setHeader?.("Vary", "Authorization, X-Community-Token, X-Rauh-Admin-Token");
  return next();
});

const requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireUser);

export const adminProcedure = publicProcedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;

    if (!isVerifiedAdmin(ctx)) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
