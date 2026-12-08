import { useLocation } from 'react-router'

/** Shows the current path and query so tests can check where a redirect led (DOM tests only). */
export function LocationProbe() {
  const { pathname, search } = useLocation()
  // A plain div: <output> has the implicit "status" role the auth forms use themselves.
  return <div data-testid="location">{pathname + search}</div>
}
