/**
 * CardioCare portal — top-level router.
 *   #/                 login (role dropdown: Patient / Doctor / Admin)
 *   #/register         create patient or doctor account
 *   #/patient/...      patient portal
 *   #/doctor/...       doctor portal
 *   #/admin/...        admin portal
 *   #/workbench/:id[/:page]  original simulator loaded with a patient (or 'lab')
 */
import { Suspense, lazy, useEffect } from 'react';
import './portal.css';
import { homeFor, navigate, useRoute, useSession } from './session';
import { Loading } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { PatientPortal } from './pages/PatientPortal';
import { DoctorPortal } from './pages/DoctorPortal';
import { AdminPortal } from './pages/AdminPortal';
// The original simulator is large, so it loads only when a doctor opens it.
const Workbench = lazy(() => import('./pages/Workbench').then((m) => ({ default: m.Workbench })));

export default function PortalApp() {
  const path = useRoute();
  const { user, ready, restore } = useSession();

  useEffect(() => { restore(); }, [restore]);

  // route guards
  useEffect(() => {
    if (!ready) return;
    const isPublic = path === '/' || path === '/register';
    if (!user && !isPublic) navigate('/');
    if (user && isPublic) navigate(homeFor(user.role));
    if (user && !isPublic && !path.startsWith('/workbench') && !path.startsWith(homeFor(user.role))) navigate(homeFor(user.role));
    // patients may open the detailed analysis only for themselves; "lab" is for clinicians
    const wbId = path.match(/^\/workbench\/([\w-]+)/)?.[1];
    if (user && wbId && user.role === 'patient' && wbId !== user.id) navigate('/patient');
  }, [ready, user, path]);

  if (!ready) return <div className="cc"><Loading /></div>;

  const wb = path.match(/^\/workbench\/([\w-]+)(?:\/([\w-]+))?/);
  if (user && wb && (user.role !== 'patient' || wb[1] === user.id)) {
    return <Suspense fallback={<div className="cc"><Loading label="Opening detailed analysis…" /></div>}><Workbench patientId={wb[1]} page={wb[2]} /></Suspense>;
  }

  return (
    <div className="cc">
      {!user && (path === '/register' ? <AuthPage mode="register" /> : <AuthPage mode="login" />)}
      {user?.role === 'patient' && path.startsWith('/patient') && <PatientPortal path={path} />}
      {user?.role === 'doctor' && path.startsWith('/doctor') && <DoctorPortal path={path} />}
      {user?.role === 'admin' && path.startsWith('/admin') && <AdminPortal path={path} />}
    </div>
  );
}
