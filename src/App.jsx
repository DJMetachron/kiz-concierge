import packageJson from '../package.json';
import { OrganizerDashboard } from './components/OrganizerDashboard';
import { ArtistDashboard } from './components/ArtistDashboard';
import { DancerDashboard } from './components/DancerDashboard';
import React, { useEffect, useState } from 'react';
import { auth, db, googleProvider } from './services/firebase';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signOut, 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword 
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';

// Alle genutzten Icons von Lucide
import { 
  User, 
  Briefcase, 
  Music, 
  LogOut, 
  ChevronRight, 
  Mail, 
  Lock, 
  Globe, 
  Sparkles,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login'); // login, signup, roles
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // 1. Auth-Status überwachen
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        await checkUserProfile(currentUser.uid);
      } else {
        setUser(null);
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // 2. Profil in Firestore prüfen/laden
  const checkUserProfile = async (uid) => {
    const docRef = doc(db, "users", uid);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      setProfile(docSnap.data());
    } else {
      setAuthMode('roles');
    }
  };

  // 3. Login/Signup Funktionen
  const handleGoogleLogin = () => signInWithPopup(auth, googleProvider);
  
  const handleEmailAuth = async (e) => {
    e.preventDefault();
    try {
      if (authMode === 'signup') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error) {
      alert(error.message);
    }
  };

  // 4. Rolle in Firestore speichern
  const selectRoles = async (chosenRoles) => {
    const newProfile = {
      uid: user.uid,
      email: user.email,
      roles: chosenRoles,
      activeRole: chosenRoles[0],
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, "users", user.uid), newProfile);
    setProfile(newProfile);
    setAuthMode('dashboard');
  };

  const toggleActiveRole = async (newRole) => {
    const updatedProfile = { ...profile, activeRole: newRole };
    await setDoc(doc(db, "users", user.uid), updatedProfile);
    setProfile(updatedProfile);
  };

  if (loading) return <div style={center}>Lade KizConcierge...</div>;

  // VIEW: LOGIN / SIGNUP (Wird separat gerendert für volle Zentrierung)
  if (!user) {
    return (
      <div style={authContainer}>
        <div style={authCard}>
          <h1 style={{ textAlign: 'center', marginBottom: '10px' }}>💃 KizConcierge</h1>
          <p style={{ textAlign: 'center', color: '#666', marginBottom: '30px' }}>Deine Tanz-Welt in einer App</p>
          <form onSubmit={handleEmailAuth} style={formStyle}>
            <div style={inputGroup}><Mail size={18} /><input type="email" placeholder="E-Mail" value={email} onChange={e => setEmail(e.target.value)} required /></div>
            <div style={inputGroup}><Lock size={18} /><input type="password" placeholder="Passwort" value={password} onChange={e => setPassword(e.target.value)} required /></div>
            <button type="submit" style={mainBtn}>{authMode === 'login' ? 'Einloggen' : 'Registrieren'}</button>
          </form>
          <div style={{ textAlign: 'center', margin: '20px 0', fontSize: '14px', color: '#888' }}>ODER</div>
          <button onClick={handleGoogleLogin} style={googleBtn}><Globe size={20} /> Mit Google anmelden</button>
          <p style={{ textAlign: 'center', marginTop: '30px', fontSize: '14px' }}>
            {authMode === 'login' ? 'Noch kein Account?' : 'Bereits Mitglied?'}
            <span onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')} style={linkBtn}>
              {authMode === 'login' ? ' Jetzt registrieren' : ' Hier einloggen'}
            </span>
          </p>
        </div>
      </div>
    );
  }

  // VIEW: ONBOARDING (Rollenauswahl)
  if (!profile || authMode === 'roles') {
    return (
      <div style={authContainer}>
        <div style={authCard}>
          <h2>Wer bist du?</h2>
          <p style={{ color: '#666', marginBottom: '20px' }}>Wähle deine Rollen aus</p>
          <div style={roleList}>
            <RoleOption icon={<User />} label="Tänzer" sub="Events finden & Tickets verwalten" onClick={() => selectRoles(['dancer'])} />
            <RoleOption icon={<Briefcase />} label="Organizer" sub="Events erstellen & verkaufen" onClick={() => selectRoles(['organizer'])} />
            <RoleOption icon={<Music />} label="Artist" sub="Bookings & Gigs managen" onClick={() => selectRoles(['artist'])} />
            <RoleOption icon={<Sparkles />} label="All-in-One" sub="Alle Funktionen freischalten" onClick={() => selectRoles(['dancer', 'organizer', 'artist'])} />
          </div>
        </div>
      </div>
    );
  }

  // VIEW: MAIN HUB (Das eigentliche Dashboard)
  return (
    <div style={globalWrapper}>
      <div style={appLayout}>
        {/* BETA RIBBON - Jetzt relativ zum Content-Rahmen positioniert */}
        <div style={ribbonContainer}>
          <div style={ribbonText}>Beta</div>
        </div>

        <header style={header}>
          <div>
            <span style={roleBadge}>{profile.activeRole.toUpperCase()}</span>
            <h1 style={{ margin: 0, fontSize: '20px' }}>Hallo {user.displayName || 'Tänzer'}!</h1>
          </div>
          <button onClick={() => signOut(auth)} style={logoutBtn}><LogOut size={20} /></button>
        </header>

        {profile.roles.length > 1 && (
          <div style={switcherCard}>
            <p style={{ margin: '0 0 10px 0', fontSize: '12px', fontWeight: 'bold', color: '#888' }}>ANSICHT WECHSELN</p>
            <div style={{ display: 'flex', gap: '10px' }}>
              {profile.roles.map(r => (
                <button 
                  key={r} 
                  onClick={() => toggleActiveRole(r)}
                  style={r === profile.activeRole ? activeSwitch : inactiveSwitch}
                >
                  {r === 'dancer' && <User size={14} />}
                  {r === 'organizer' && <Briefcase size={14} />}
                  {r === 'artist' && <Music size={14} />}
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        <main style={{ marginTop: '20px' }}>
          {profile.activeRole === 'dancer' && <DancerDashboard user={user} />}
          {profile.activeRole === 'organizer' && <OrganizerDashboard user={user} />}
          {profile.activeRole === 'artist' && <ArtistDashboard user={user} />}
        </main>

        <footer style={globalFooter}>
          KizConcierge v{packageJson.version} • Built with ❤️ for Dancers
        </footer>
      </div>
    </div>
  );
}

// --- KLEINE KOMPONENTEN ---
const RoleOption = ({ icon, label, sub, onClick }) => (
  <div onClick={onClick} style={roleItem}>
    <div style={roleIcon}>{icon}</div>
    <div style={{ flex: 1 }}>
      <div style={{ fontWeight: 'bold' }}>{label}</div>
      <div style={{ fontSize: '12px', color: '#666' }}>{sub}</div>
    </div>
    <ChevronRight size={18} color="#ccc" />
  </div>
);

// --- STYLES ---

const globalWrapper = {
  minHeight: '100vh',
  backgroundColor: '#F2F2F7',
  width: '100%'
};

const appLayout = {
  position: 'relative', // Ermöglicht das absolute Ribbon innerhalb der App
  padding: '40px 20px', // Oben etwas mehr Platz für das Ribbon
  maxWidth: '500px',
  margin: '0 auto',
  fontFamily: 'sans-serif'
};

// Ribbon Styles - Jetzt auf position: absolute geändert
const ribbonContainer = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '85px',
  height: '85px',
  overflow: 'hidden',
  zIndex: 1000,
  pointerEvents: 'none',
  borderRadius: '24px 0 0 0' // Matcht die Abrundung falls vorhanden
};

const ribbonText = {
  display: 'inline-block',
  width: '120px',
  padding: '4px 0',
  backgroundColor: '#FF3B30',
  color: '#fff',
  fontSize: '11px',
  fontWeight: 'bold',
  textAlign: 'center',
  textTransform: 'uppercase',
  transform: 'rotate(-45deg) translate(-32px, 12px)',
  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
  letterSpacing: '1px'
};

const globalFooter = {
  textAlign: 'center',
  fontSize: '10px',
  color: '#8E8E93',
  padding: '40px 0 20px 0',
  width: '100%'
};

const authContainer = { backgroundColor: '#F2F2F7', minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' };
const authCard = { backgroundColor: '#fff', padding: '30px', borderRadius: '24px', width: '100%', maxWidth: '400px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)' };
const formStyle = { display: 'flex', flexDirection: 'column', gap: '15px' };
const inputGroup = { display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: '#F2F2F7', padding: '12px', borderRadius: '12px' };
const mainBtn = { backgroundColor: '#007AFF', color: '#fff', border: 'none', padding: '14px', borderRadius: '12px', fontWeight: 'bold', fontSize: '16px', cursor: 'pointer' };
const googleBtn = { backgroundColor: '#fff', color: '#000', border: '1px solid #E5E5EA', padding: '12px', borderRadius: '12px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%', cursor: 'pointer' };
const linkBtn = { color: '#007AFF', fontWeight: 'bold', cursor: 'pointer', marginLeft: '5px' };
const roleList = { display: 'flex', flexDirection: 'column', gap: '12px' };
const roleItem = { display: 'flex', alignItems: 'center', gap: '15px', padding: '15px', border: '1px solid #E5E5EA', borderRadius: '16px', cursor: 'pointer', backgroundColor: '#fff' };
const roleIcon = { backgroundColor: '#F2F2F7', padding: '10px', borderRadius: '12px' };
const header = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' };
const roleBadge = { fontSize: '10px', fontWeight: '800', color: '#007AFF', letterSpacing: '1px' };
const logoutBtn = { background: 'none', border: 'none', cursor: 'pointer', color: '#FF3B30' };
const switcherCard = { backgroundColor: '#fff', padding: '15px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' };
const activeSwitch = { backgroundColor: '#000', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' };
const inactiveSwitch = { backgroundColor: '#F2F2F7', color: '#666', border: 'none', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' };
const center = { display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#F2F2F7' };

export default App;