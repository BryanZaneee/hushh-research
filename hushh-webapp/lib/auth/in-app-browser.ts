/**
 * Browsers embedded in another app, such as Instagram or TikTok. Google refuses
 * sign-in there (403 disallowed_useragent) and provider popups are unreliable.
 *
 * Matched by user agent, so an app that hides its name still shows the
 * ordinary buttons. Add its token here.
 */
const IN_APP_BROWSER =
  /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|Twitter for|\bLine\/|; wv\)/i;

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER.test(userAgent);
}
