/** The look of a screen, chosen by its address alone. It grants nothing: the API checks every request. */
export type View = 'candidate' | 'staff-sign-in' | 'workbench' | 'control';

const isWithin = (path: string, area: string) => path === area || path.startsWith(`${area}/`);

export function viewFor(pathname: string): View {
  // Routes match regardless of case, so the look does too.
  const path = pathname.toLowerCase();
  if (isWithin(path, '/staff/sign-in')) return 'staff-sign-in';
  if (isWithin(path, '/staff/admin')) return 'control';
  return isWithin(path, '/staff') ? 'workbench' : 'candidate';
}
