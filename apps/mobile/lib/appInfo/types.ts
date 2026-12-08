export type AppInfo = {
  appVersion: string;
  buildVersion?: string | undefined;
  updateId?: string | undefined;
  commitSha?: string | undefined;
  environment?: string | undefined;
};

export type GetAppInfo = () => AppInfo;
