export const APP_TITLE = 'Preflightnet';

/**
 * Page title for each route (React Navigation sets document.title on the web;
 * WCAG 2.4.2 Page Titled). Screens about one thing set their own title with
 * `navigation.setOptions({ title })`, e.g. the school name on a school page.
 */
export function formatDocumentTitle(
  options: Record<string, any> | undefined,
  route: { name: string } | undefined,
): string {
  if (!route || route.name === 'Home') return `${APP_TITLE}: Find a flight school`;
  const title = options?.title ?? route.name;
  return `${title} | ${APP_TITLE}`;
}
