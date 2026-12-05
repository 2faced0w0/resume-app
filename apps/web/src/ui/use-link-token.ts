import { useLocation } from 'react-router';

/** Links carry their token after "#", which browsers never send to a server. */
export function useLinkToken(): string | null {
  const { hash } = useLocation();
  return new URLSearchParams(hash.slice(1)).get('token');
}
