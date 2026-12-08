import type { MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { buildCspReportUri } from "@animeishi/observability";

type SecurityHeadersBindings = {
  SENTRY_DSN?: string;
  ENVIRONMENT?: string;
};

export const SHARE_INLINE_HANDLER_HASHES = [
  "'sha256-yKVBJZecSZPqtfo+6R2DcjV4/M+l5Z0Zc56oRgERL2k='",
  "'sha256-9f8ZK5epjuMsYtXFjPqrgJI0L4QOAUYmJdHtT+RSH/c='",
];

export function securityHeaders(): MiddlewareHandler<{
  Bindings: SecurityHeadersBindings;
}> {
  return (c, next) => {
    const reportUri = buildCspReportUri(c.env.SENTRY_DSN, c.env.ENVIRONMENT);
    const csp =
      c.req.path === "/ui"
        ? {}
        : {
            contentSecurityPolicyReportOnly: {
              defaultSrc: ["'none'"],
              imgSrc: ["'self'", "https:"],
              styleSrc: ["'unsafe-inline'"],
              scriptSrcAttr: [
                "'unsafe-hashes'",
                ...SHARE_INLINE_HANDLER_HASHES,
              ],
              baseUri: ["'none'"],
              formAction: ["'none'"],
              frameAncestors: ["'none'"],
              ...(reportUri ? { reportUri } : {}),
            },
          };
    return secureHeaders({
      ...csp,
      strictTransportSecurity: "max-age=31536000; includeSubDomains",
      xContentTypeOptions: true,
      referrerPolicy: "strict-origin-when-cross-origin",
      xFrameOptions: "DENY",
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
      xDnsPrefetchControl: false,
      xDownloadOptions: false,
      xPermittedCrossDomainPolicies: false,
      xXssProtection: false,
    })(c, next);
  };
}
