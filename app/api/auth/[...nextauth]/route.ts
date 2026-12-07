// Auth.js endpoints (session, CSRF, sign-out). Sign-in itself goes through app/login/actions.ts.
import { handlers } from "@/server/auth/auth";

export const { GET, POST } = handlers;
