import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
      authorization: {
        params: {
          // Request Drive appdata access alongside normal profile scopes
          scope:
            "openid email profile https://www.googleapis.com/auth/drive.appdata",
          // Always prompt so the Drive scope is reliably granted
          prompt: "consent",
          access_type: "offline",
        },
      },
    }),
  ],
  callbacks: {
    // Called when a JWT is created; store the Google access token
    jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
      }
      return token;
    },
    // Called when session is accessed; expose the access token to the server
    session({ session, token }) {
      session.accessToken = token.accessToken as string;
      return session;
    },
  },
});
