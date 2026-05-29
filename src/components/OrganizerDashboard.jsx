import React, { useState, useEffect } from 'react';
import { db, storage } from '../services/firebase';
import { collection, addDoc, query, where, onSnapshot, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { 
  PlusCircle, Calendar, MapPin, Music, Tag, AlignLeft, LayoutDashboard, 
  UserPlus, CreditCard, Home, Link, ChevronDown, ChevronUp, Send, Trash2, 
  Edit3, Upload, Check, Clock, Info, Users, Settings, Wand2, Loader2, Globe, X
} from 'lucide-react';

export function OrganizerDashboard({ user }) {
  // --- STATES ---
  const [activeTab, setActiveTab] = useState('events');
  const [expandedSection, setExpandedSection] = useState('basis');
  const [myEvents, setMyEvents] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [uploading, setUploading] = useState(false);
  
  // KI & Highlighting State
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [rawText, setRawText] = useState('');
  const [aiHighlightedFields, setAiHighlightedFields] = useState(new Set());
  
  // --- EXTERNAL PARTNER SYNC STATES ---
  const [externalEvents, setExternalEvents] = useState([]);
  const [isFetchingExternal, setIsFetchingExternal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const initialForm = {
    name: '', organizer: '', type: 'Festival', startDate: '', endDate: '', doorTime: '', workshopTime: '', partyTime: '',
    venueName:'', address: '', city: '', country: '', lat: '', lng: '', parking: '', publicTransport: '',
    bookingLink:'', priceFullPass: '', pricePartyPass: '', priceWorkshopPass: '', priceDayPass: '', pricePhases: '',
    artists:'', djs: '', genres: 'Kizomba', hotelInfo: '', hotelPackages: '',
    programWorkshops: '', programParties: '', programSpecials: '',
    cloakroomInfo: '', rules: '', communityLinks: '', snacksDrinks: '', website: '', socialMedia: '', contactEmail: '',
    importUrl:'' 
  };
  
  const [eventForm, setEventForm] = useState(initialForm);
  const [bookingData, setBookingData] = useState({ artistId: '', eventName: '', price: '', message: '' });

  // --- REALTIME DATA LOADING ---
  useEffect(() => {
    const qE = query(collection(db, "events"), where("organizerId","==", user.uid));
    const unsubE = onSnapshot(qE, (snapshot) => setMyEvents(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))));
    
    const qB = query(collection(db, "bookings_artists"), where("organizerId", "==", user.uid));
    const unsubB = onSnapshot(qB, (snapshot) => setSentRequests(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))));
    
    return () => { unsubE(); unsubB(); };
  }, [user.uid]);

  // --- HELPERS ---
  const getAiProps = (fieldName) => ({
    isAiGenerated: aiHighlightedFields.has(fieldName),
    onManualChange: () => {
      const newSet = new Set(aiHighlightedFields);
      newSet.delete(fieldName);
      setAiHighlightedFields(newSet);
    }
  });

  // --- PARTNER SYNC LOGIC (Mit Pagination) ---
  const fetchPartnerEvents = async (page = 1) => {
    setIsFetchingExternal(true);
    try {
      // Wichtig: per_page auf 20 reduziert, um den 413 Payload Too Large Fehler beim Proxy zu vermeiden!
      const targetUrl = encodeURIComponent(`https://kizomba-world.com/wp-json/tribe/events/v1/events/?per_page=20&page=${page}`);
      const response = await fetch(`https://corsproxy.io/?${targetUrl}`);
      
      if (!response.ok) throw new Error("Netzwerk-Fehler beim Proxy");
      
      const data = await response.json(); 
      
      if (page === 1) {
        setExternalEvents(data.events || []); 
      } else {
        setExternalEvents(prev => [...prev, ...(data.events || [])]); 
      }
      
      setCurrentPage(page);
      setTotalPages(data.total_pages || 1); 
    } catch (err) {
      console.error(err);
      alert("Fehler beim Laden der Partner-Events: " + err.message);
    } finally {
      setIsFetchingExternal(false);
    }
  };

  const loadIntoMagicBox = (extEvent) => {
    const cleanDescription = extEvent.description.replace(/<[^>]*>?/gm, ' '); 
    const combinedText = `
      BITTE AUSWERTEN:
      Event-Titel: ${extEvent.title}
      Start: ${extEvent.start_date}
      Ende: ${extEvent.end_date}
      Link: ${extEvent.url}
      Beschreibung: ${cleanDescription}
    `;
    setRawText(combinedText);
    setExternalEvents([]); // Liste schließen, damit man das Formular sieht
    window.scrollTo({ top: 0, behavior: 'smooth' });
    alert("Event in die Magic Box geladen! Klicke jetzt auf 'Daten magisch ausfüllen'.");
  };

  // --- KI IMPORT LOGIK (Claude Opus 4.7) ---
  const handleAiImport = async () => {
    if (!rawText && !eventForm.importUrl) {
      alert("Bitte kopiere zuerst den Event-Text in das Feld oder gib eine URL an.");
      return;
    }
    const apiKey = import.meta.env.VITE_CLAUDE_API_KEY;
    if (!apiKey) return alert("API Key (VITE_CLAUDE_API_KEY) nicht gefunden!");
    
    setIsAiLoading(true);
    try {
      const API_URL ="https://api.anthropic.com/v1/messages";
      
      const prompt = `Analysiere diesen Text/URL und extrahiere Event-Infos. Antworte NUR mit validem JSON.
      WICHTIG: Trenne Stadt und Land sauber in die Felder "city" und "country".
      ZUSÄTZLICH: Ermittle die geografischen Koordinaten (lat, lng) der Location so genau wie möglich basierend auf der Adresse.
      Keys: name, organizer, type, startDate, endDate, doorTime, workshopTime, partyTime, venueName, address, city, country, lat, lng, parking, publicTransport, bookingLink, priceFullPass, pricePartyPass, pricePhases, artists, djs, genres, hotelInfo, rules, website, contactEmail. 
      Text: ${rawText || eventForm.importUrl}`;
      
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: "claude-opus-4-7",
          max_tokens: 2500,
          messages: [{ role: "user", content: prompt }]
        })
      });
      
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      
      const aiText = data.content[0].text;
      const extractedData = JSON.parse(aiText.replace(/```json|```/g, "").trim());
      
      // WASCHSTRASSE
      const sanitizedData = {};
      Object.keys(initialForm).forEach(key => {
        sanitizedData[key] = (extractedData[key] === null || extractedData[key] === undefined) ? "" : String(extractedData[key]);
      });
      
      // Highlight setzen
      const filledKeys = Object.keys(sanitizedData).filter(key => sanitizedData[key] !== "");
      setAiHighlightedFields(new Set(filledKeys));
      setEventForm(prev => ({ ...prev, ...sanitizedData }));
      
      alert("Claude hat die Daten inkl. Koordinaten extrahiert! Die lila markierten Felder wurden gefüllt.");
      setExpandedSection('basis');
    } catch (err) {
      console.error(err);
      alert("Fehler beim KI-Einlesen: " + err.message);
    } finally {
      setIsAiLoading(false);
    }
  };

  // --- FIREBASE CRUD ---
  const handleSaveEvent = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await updateDoc(doc(db, "events", editingId), { ...eventForm, updatedAt: new Date().toISOString() });
        alert("Änderungen gespeichert! ✅");
      } else {
        await addDoc(collection(db, "events"), { ...eventForm, organizerId: user.uid, createdAt: new Date().toISOString() });
        alert("Event veröffentlicht! 🎉");
      }
      setEventForm(initialForm);
      setAiHighlightedFields(new Set());
      setEditingId(null);
      setRawText('');
    } catch (err) { 
      console.error(err); 
      alert("Fehler beim Speichern.");
    }
  };

  const startEdit = (ev) => {
    const cleaned = { ...initialForm, ...ev };
    setEventForm(cleaned);
    setEditingId(ev.id);
    setExpandedSection('basis');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteEvent = async (id) => {
    if(window.confirm("Event wirklich löschen?")) await deleteDoc(doc(db, "events", id));
  };

  const SectionHeader = ({ id, title, icon: Icon, optional }) => (
    <div onClick={() => setExpandedSection(expandedSection=== id ? null : id)} style={sectionHeaderStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Icon size={20} color={expandedSection === id ? '#AF52DE' : '#666'} />
        <span style={{ fontWeight: 'bold' }}>{title}</span>
        {optional && <span style={optionalBadge}>Optional</span>}
      </div>
      {expandedSection === id ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '80px' }}>
      {/* TABS */}
      <div style={tabContainer}>
        <button onClick={() => setActiveTab('events')} style={activeTab === 'events' ? activeTabBtn : inactiveTabBtn}><LayoutDashboard size={18} /> Events</button>
        <button onClick={() => setActiveTab('artist-booking')} style={activeTab === 'artist-booking' ? activeTabBtn : inactiveTabBtn}><UserPlus size={18} /> Bookings</button>
      </div>

      {activeTab === 'events' && (
        <>
          <div style={card}>
            <h2 style={{ fontSize: '18px', marginBottom: '15px' }}>{editingId ? "Event bearbeiten" : "Event Wizard"}</h2>
          
            {/* --- PARTNER SYNC BEREICH --- */}
            <div style={{ marginBottom: '25px' }}>
              <button 
                type="button"
                onClick={() => fetchPartnerEvents(1)} 
                style={{...inactiveTabBtn, background: '#fff', border: '1px solid #AF52DE', color: '#AF52DE', width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px'}}
                disabled={isFetchingExternal}
              >
                {isFetchingExternal && currentPage === 1 ? <Loader2 className="spin" size={16} /> : <Globe size={16} />}
                {isFetchingExternal && currentPage === 1 ? "Lade Partner-Daten..." : "Events von Kizomba-World.com laden"}
              </button>

              {externalEvents.length > 0 && (
                <div className="animate-fade-in" style={{ 
                  background: '#fff', 
                  borderRadius: '15px', 
                  marginTop: '10px', 
                  border: '1px solid #eee',
                  maxHeight: '450px', 
                  overflowY: 'auto',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.05)' 
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px', borderBottom: '1px solid #eee', position: 'sticky', top: 0, background: '#fff' }}>
                    <b style={{fontSize: '13px', color: '#AF52DE'}}>Gefundene Events ({externalEvents.length})</b>
                    <X size={18} onClick={() => setExternalEvents([])} style={{cursor: 'pointer', color: '#666'}} />
                  </div>
                  
                  <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {externalEvents.map(ee => {
                      const isAlreadyImported = myEvents.some(myEv => myEv.name.toLowerCase() === ee.title.toLowerCase());
                      
                      return (
                        <div key={ee.id} style={{ padding: '12px', background: isAlreadyImported ? '#f9f9f9' : '#f5f0f7', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{fontSize: '13px', flex: 1, paddingRight: '10px', opacity: isAlreadyImported ? 0.5 : 1}}>
                            <strong dangerouslySetInnerHTML={{__html: ee.title}}></strong><br/>
                            <small style={{color: '#666'}}>{ee.start_date.split(' ')[0]}</small>
                          </div>
                          <button 
                            type="button"
                            onClick={() => loadIntoMagicBox(ee)}
                            disabled={isAlreadyImported}
                            style={{ padding: '8px 12px', borderRadius: '10px', background: isAlreadyImported ? '#ccc' : '#AF52DE', color: '#fff', border: 'none', fontSize: '12px', fontWeight: 'bold', cursor: isAlreadyImported ? 'not-allowed' : 'pointer', minWidth: '75px' }}
                          >
                            {isAlreadyImported ? 'Importiert' : 'Import'}
                          </button>
                        </div>
                      )
                    })}

                    {/* PAGINATION / MEHR LADEN BUTTON */}
                    {currentPage < totalPages && (
                      <button 
                        type="button"
                        onClick={() => fetchPartnerEvents(currentPage + 1)}
                        disabled={isFetchingExternal}
                        style={{ width: '100%', padding: '12px', marginTop: '10px', background: '#f5f0f7', border: '1px dashed #AF52DE', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', color: '#AF52DE', display: 'flex', justifyContent: 'center', gap: '10px' }}
                      >
                        {isFetchingExternal && currentPage > 1 ? <Loader2 className="spin" size={16} /> : "Mehr Events laden"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* MAGIC AI BOX */}
            <div style={aiImportBox}>
              <h3 style={{fontSize: '14px', marginBottom: '10px', display:'flex', alignItems:'center', gap:'8px'}}><Wand2 size={16} color="#AF52DE" /> Magic AI Import</h3>
              <textarea 
                placeholder="Facebook-Event Beschreibung oder Text hier reinkopieren..." 
                style={{...textAreaStyle, minHeight: '100px', border: '1px solid #ddd'}}
                value={rawText}
                onChange={e => setRawText(e.target.value)}
              />
              <button type="button" onClick={handleAiImport} style={aiBtn} disabled={isAiLoading}>
                {isAiLoading ? <Loader2 size={16} className="spin" /> : <Wand2 size={16} />}
                {isAiLoading ? "Claude liest..." : "Daten magisch ausfüllen"}
              </button>
            </div>

            <form onSubmit={handleSaveEvent}>
              {/* 1. BASIS */}
              <SectionHeader id="basis" title="Basisinfos" icon={Tag} />
              {expandedSection === 'basis' && (
                <div style={sectionContent}>
                  <InputField label="Eventname *" value={eventForm.name} onChange={v => setEventForm({...eventForm, name: v})} {...getAiProps('name')} required />
                  <InputField label="Veranstalter *" value={eventForm.organizer} onChange={v => setEventForm({...eventForm, organizer: v})} {...getAiProps('organizer')} required />
                  <SelectField label="Typ" value={eventForm.type} onChange={v => setEventForm({...eventForm, type: v})} options={['Festival', 'Weekender', 'Bootcamp', 'Party', 'Social', 'Workshop']} {...getAiProps('type')} />
                </div>
              )}

              {/* 2. ORT & ZEIT */}
              <SectionHeader id="timeplace" title="Datum & Location" icon={MapPin} />
              {expandedSection === 'timeplace' && (
                <div style={sectionContent}>
                  <div style={row}>
                    <InputField type="date" label="Start *" value={eventForm.startDate} onChange={v => setEventForm({...eventForm, startDate: v})} {...getAiProps('startDate')} required />
                    <InputField type="date" label="Ende" value={eventForm.endDate} onChange={v => setEventForm({...eventForm, endDate: v})} {...getAiProps('endDate')} />
                  </div>
                  <div style={row}>
                    <InputField label="Stadt *" value={eventForm.city} onChange={v => setEventForm({...eventForm, city: v})} {...getAiProps('city')} required />
                    <InputField label="Land *" value={eventForm.country} onChange={v => setEventForm({...eventForm, country: v})} {...getAiProps('country')} required />
                  </div>
                  <InputField label="Venue & Adresse" value={eventForm.address} onChange={v => setEventForm({...eventForm, address: v})} {...getAiProps('address')} />
                  
                  <div style={row}>
                    <InputField label="Breitengrad (Lat)" value={eventForm.lat} onChange={v => setEventForm({...eventForm, lat: v})} {...getAiProps('lat')} placeholder="z.B. 52.520" />
                    <InputField label="Längengrad (Lng)" value={eventForm.lng} onChange={v => setEventForm({...eventForm, lng: v})} {...getAiProps('lng')} placeholder="z.B. 13.404" />
                  </div>

                  <div style={row}>
                    <InputField label="Einlass" value={eventForm.doorTime} onChange={v => setEventForm({...eventForm, doorTime: v})} {...getAiProps('doorTime')} />
                    <InputField label="Party" value={eventForm.partyTime} onChange={v => setEventForm({...eventForm, partyTime: v})} {...getAiProps('partyTime')} />
                  </div>
                </div>
              )}

              {/* 3. TICKETS */}
              <SectionHeader id="tickets" title="Tickets & Preise" icon={CreditCard} optional />
              {expandedSection === 'tickets' && (
                <div style={sectionContent}>
                  <InputField label="Buchungslink" value={eventForm.bookingLink} onChange={v => setEventForm({...eventForm, bookingLink: v})} {...getAiProps('bookingLink')} />
                  <div style={row}>
                    <InputField label="Full Pass €" value={eventForm.priceFullPass} onChange={v => setEventForm({...eventForm, priceFullPass: v})} {...getAiProps('priceFullPass')} />
                    <InputField label="Party Pass €" value={eventForm.pricePartyPass} onChange={v => setEventForm({...eventForm, pricePartyPass: v})} {...getAiProps('pricePartyPass')} />
                  </div>
                  <textarea
                    placeholder="Preisstufen / Phasen..." 
                    value={eventForm.pricePhases}
                    onChange={e => { setEventForm({...eventForm, pricePhases: e.target.value}); getAiProps('pricePhases').onManualChange(); }} 
                    style={{...textAreaStyle, border: aiHighlightedFields.has('pricePhases') ? '1px solid #AF52DE' : 'none'}} 
                  />
                </div>
              )}

              {/* 4. LINE-UP */}
              <SectionHeader id="lineup" title="Artists & Musik" icon={Music} optional />
              {expandedSection === 'lineup' && (
                <div style={sectionContent}>
                  <SelectField label="Genre" value={eventForm.genres} onChange={v => setEventForm({...eventForm, genres: v})} options={['Kizomba', 'Urbankiz', 'Bachata', 'Salsa', 'Zouk', 'Mixed']} {...getAiProps('genres')} />
                  <textarea placeholder="Artists & Lehrer..." value={eventForm.artists} onChange={e => { setEventForm({...eventForm, artists: e.target.value}); getAiProps('artists').onManualChange(); }} style={{...textAreaStyle, border: aiHighlightedFields.has('artists') ? '1px solid #AF52DE' : 'none'}} />
                  <textarea placeholder="DJs..." value={eventForm.djs} onChange={e => { setEventForm({...eventForm, djs: e.target.value}); getAiProps('djs').onManualChange(); }} style={{...textAreaStyle, border: aiHighlightedFields.has('djs') ? '1px solid #AF52DE' : 'none'}} />
                </div>
              )}

              {/* 5. EXTRA */}
              <SectionHeader id="extra" title="Unterkunft & Orga" icon={Home} optional />
              {expandedSection === 'extra' && (
                <div style={sectionContent}>
                  <textarea placeholder="Hotel Infos..." value={eventForm.hotelInfo} onChange={e => { setEventForm({...eventForm, hotelInfo: e.target.value}); getAiProps('hotelInfo').onManualChange(); }} style={{...textAreaStyle, border: aiHighlightedFields.has('hotelInfo') ? '1px solid #AF52DE' : 'none'}} />
                  <textarea placeholder="Regeln & Orga..." value={eventForm.rules} onChange={e => { setEventForm({...eventForm, rules: e.target.value}); getAiProps('rules').onManualChange(); }} style={{...textAreaStyle, border: aiHighlightedFields.has('rules') ? '1px solid #AF52DE' : 'none'}} />
                </div>
              )}

              <button type="submit" style={submitBtn}>{editingId ? "Update speichern" : "Event veröffentlichen"}</button>
              {editingId && <button type="button" onClick={() => {setEditingId(null); setEventForm(initialForm);}} style={cancelBtn}>Abbrechen</button>}
            </form>
          </div>

          <h3 style={{ fontSize: '14px', color: '#888', marginTop: '30px' }}>Deine Events</h3>
          {myEvents.map(ev => (
            <div key={ev.id} style={miniCard}>
              <div style={{flex: 1}}><b>{ev.name}</b><br/><small>{ev.city}{ev.country ? `, ${ev.country}` : ''} | {ev.startDate}</small></div>
              <div style={{display: 'flex', gap: '8px'}}>
                <button onClick={() => startEdit(ev)} style={iconBtn}><Edit3 size={18} color="#007AFF" /></button>
                <button onClick={() => deleteEvent(ev.id)} style={iconBtn}><Trash2 size={18} color="#FF3B30" /></button>
              </div>
            </div>
          ))}
        </>
      )}

      {/* BOOKING TAB */}
      {activeTab === 'artist-booking' && (
        <div style={{display: 'flex', flexDirection: 'column', gap: '20px'}}>
          <div style={card}>
            <h3>🚀 Artist-Anfrage</h3>
            <form onSubmit={async (e) => { 
              e.preventDefault(); 
              await addDoc(collection(db, "bookings_artists"), { ...bookingData, organizerId: user.uid, status: 'pending', createdAt: new Date().toISOString() }); 
              alert("Anfrage gesendet!"); 
              setBookingData({ artistId: '', eventName: '', price: '', message: '' }); 
            }} style={{display: 'flex', flexDirection: 'column', gap: '10px'}}>
              <input style={inputStyle} placeholder="Artist ID" value={bookingData.artistId} onChange={e => setBookingData({...bookingData, artistId: e.target.value})} required />
              <input style={inputStyle} placeholder="Event Name" value={bookingData.eventName} onChange={e => setBookingData({...bookingData, eventName: e.target.value})} required />
              <input style={inputStyle} type="number" placeholder="Gage €" value={bookingData.price} onChange={e => setBookingData({...bookingData, price: e.target.value})} required />
              <textarea style={textAreaStyle} placeholder="Nachricht..." value={bookingData.message} onChange={e => setBookingData({...bookingData, message: e.target.value})} required />
              <button type="submit" style={submitBtn}>Anfrage senden</button>
            </form>
          </div>
          <h3>Gesendete Anfragen</h3>
          {sentRequests.map(req => (
            <div key={req.id} style={miniCard}>
              <div style={{flex: 1}}><b>{req.eventName}</b> — {req.status}<br/><small>{req.price}€</small></div>
              {req.status === 'confirmed' &&<Check color="#34C759" size={20} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// --- HELPER COMPONENTS ---
const InputField = ({ label, value, onChange, type="text", placeholder, required, isAiGenerated, onManualChange }) => (
  <div style={{ marginBottom: '10px', flex: 1 }}>
    <label style={{...labelStyle, color: isAiGenerated ? '#AF52DE' : '#888'}}>
      {label} {isAiGenerated && "✨"}
    </label>
    <input 
      type={type} 
      value={value} 
      onChange={e => { onChange(e.target.value); if(onManualChange) onManualChange(); }} 
      placeholder={placeholder} 
      style={{
        ...inputStyle,
        border: isAiGenerated ? '1.5px solid #AF52DE' : 'none',
        boxShadow: isAiGenerated ? '0 0 10px rgba(175, 82, 222, 0.15)' : 'none'
      }}
      required={required} 
    />
  </div>
);

const SelectField = ({ label, value, onChange, options, isAiGenerated, onManualChange }) => (
  <div style={{ marginBottom: '10px', flex: 1 }}>
    <label style={{...labelStyle, color: isAiGenerated ? '#AF52DE' : '#888'}}>
      {label} {isAiGenerated && "✨"}
    </label>
    <select value={value} onChange={e => { onChange(e.target.value); if(onManualChange) onManualChange(); }} style={{...inputStyle, border: isAiGenerated ? '1.5px solid #AF52DE' : 'none'}}>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  </div>
);

// --- STYLES ---
const labelStyle = { fontSize: '11px', fontWeight: 'bold', marginLeft: '5px', display: 'block', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' };
const inputStyle = { width: '100%', padding: '12px', borderRadius: '12px', border: 'none', background: '#f2f2f7', fontSize: '15px', outline: 'none', boxSizing: 'border-box', transition: 'all 0.3s' };
const textAreaStyle = { ...inputStyle, minHeight: '60px', fontFamily: 'inherit' };
const tabContainer = { display: 'flex', gap: '8px', background: '#e5e5ea', padding: '4px', borderRadius: '12px' };
const activeTabBtn = { flex: 1, background: '#fff', border: 'none', padding: '10px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' };
const inactiveTabBtn = { flex: 1, background: 'transparent', border: 'none', padding: '10px', color: '#666', cursor: 'pointer' };
const card = { background: '#fff', padding: '20px', borderRadius: '24px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' };
const submitBtn = { width: '100%', background: '#007AFF', color: '#fff', border: 'none', padding: '16px', borderRadius: '16px', fontWeight: 'bold', fontSize: '16px', marginTop: '20px', cursor: 'pointer' };
const cancelBtn = { width: '100%', background: '#eee', color: '#666', border: 'none', padding: '12px', borderRadius: '16px', marginTop: '10px', cursor: 'pointer' };
const miniCard = { background: '#fff', padding: '15px', borderRadius: '16px', marginBottom: '10px', display: 'flex', alignItems: 'center', border: '1px solid #eee' };
const iconBtn = { background: 'none', border: 'none', cursor: 'pointer', padding: '5px' };
const sectionHeaderStyle= { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid #f2f2f7', cursor: 'pointer' };
const sectionContent = { padding: '15px 0', display: 'flex', flexDirection: 'column' };
const optionalBadge = { fontSize: '9px', background: '#E5E5EA', color: '#666', padding: '2px 6px', borderRadius: '4px', marginLeft: '10px' };
const row = { display: 'flex', gap: '10px' };
const aiImportBox = { background: 'linear-gradient(135deg, #fdfcfd 0%, #f5f0f7 100%)', padding: '20px', borderRadius: '20px', marginBottom: '25px', border: '1px dashed #AF52DE'};
const aiBtn = { width: '100%', marginTop: '12px', background: '#AF52DE', color: '#fff', border: 'none', padding: '14px', borderRadius: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', cursor: 'pointer' };