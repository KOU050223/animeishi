import type { MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { buildCspReportUri } from "@animeishi/observability";
import { OPENAPI_UI_PATH } from "@api/lib/openapi";

type SecurityHeadersBindings = {
  SENTRY_DSN?: string;
  ENVIRONMENT?: string;
};

export const SHARE_INLINE_HANDLER_HASHES = {
  WORK_IMAGE_ONERROR: "'sha256-yKVBJZecSZPqtfo+6R2DcjV4/M+l5Z0Zc56oRgERL2k='",
  REMOVE_IMAGE_ONERROR: "'sha256-9f8ZK5epjuMsYtXFjPqrgJI0L4QOAUYmJdHtT+RSH/c='",
} as const;

export function securityHeaders(): MiddlewareHandler<{
  Bindings: SecurityHeadersBindings;
}> {
  return (c, next) => {
    const reportUri = buildCspReportUri(c.env.SENTRY_DSN, c.env.ENVIRONMENT);
    const csp =
      c.req.path === OPENAPI_UI_PATH
        ? {}
        : {
            contentSecurityPolicyReportOnly: {
              defaultSrc: ["'none'"],
              imgSrc: ["'self'", "https:"],
              styleSrc: ["'unsafe-inline'"],
              scriptSrcAttr: [
                "'unsafe-hashes'",
                ...Object.values(SHARE_INLINE_HANDLER_HASHES),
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
