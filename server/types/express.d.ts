// Request fields added by our middleware (verifyToken, contracts/http.js validate*), for per-file @ts-check.
export {};

declare global {
  namespace Express {
    interface Request {
      user: { userId?: any; displayName?: string; isGuest?: boolean; [key: string]: any };
      validatedBody?: any;
      validatedQuery?: any;
    }
  }
}
