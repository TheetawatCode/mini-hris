import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import type { Actor } from "./actor";
import { authorizeDemo, authorizePassword } from "./credentials";

function toAuthUser(actor: Actor | null) {
  return actor && { id: actor.userId, name: actor.name, email: actor.email };
}

/**
 * Auth.js v5, Credentials + JWT. The token carries only the user id (`sub`);
 * role and active status are re-read from the DB by the guards on every request.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  trustHost: true,
  providers: [
    Credentials({
      id: "password",
      credentials: { email: {}, password: {} },
      authorize: async (input) => toAuthUser(await authorizePassword(getDb(), input, businessToday())),
    }),
    Credentials({
      id: "demo",
      credentials: { role: {} },
      authorize: async (input) => toAuthUser(await authorizeDemo(getDb(), input, businessToday())),
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
