import React, { useState, useEffect, useMemo } from 'react';
import { GoogleMap, useJsApiLoader, Marker, MarkerClusterer } from '@react-google-maps/api';
import { db, storage } from '../services/firebase';
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, where, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { 
  Search, MapPin, Calendar as CalIcon, Ticket, X, Music, 
  ChevronLeft, ChevronRight, List as ListIcon, Calendar,
  Clock, Info, ExternalLink, Euro, Users, Home, Settings, Link,
  Wallet, Briefcase, CheckCircle2, Circle, Upload, Trash2, FileText, Loader2,
  AlertCircle, Plus, ChevronDown, ChevronUp, Plane, Sparkles, Globe, RotateCcw, Send, File, Map as MapIcon
} from 'lucide-react';

// 🎨 Genre Farbschema
const GENRE_COLORS = {
  'Kizomba': '#AF52DE', 'Urbankiz': '#5856D6', 'Bachata': '#FF2D55',
  'Salsa': '#FF9500', 'Mixed': '#8E8E93', 'Default': '#007AFF'
};

// Hilfsfunktion für die dynamischen Status-Farben im Wallet
const getIconColor = (booking, type) => {
  if (!booking || !booking.items) return '#8E8E93';
  const items = booking.items;

  if (type === 'ticket') {
    return items['ticket']?.url ? '#34C759' : '#FF3B30'; 
  }
  if (type === 'hotel') {
    if (!items['hotel']) return '#8E8E93'; 
    return items['hotel'].url ? '#34C759' : '#FF3B30'; 
  }
  if (type === 'travel') {
    const travelItems = ['arrival', 'departure', 'transfer_arrival', 'transfer_departure'];
    const addedTravelItems = travelItems.filter(key => items[key]);
    if (addedTravelItems.length === 0) return '#8E8E93'; 
    const hasUploadedTravel = addedTravelItems.some(key => items[key].url);
    return hasUploadedTravel ? '#34C759' : '#FF3B30';
  }
  return '#AF52DE';
};

const CHECKLIST_OPTIONS = [
  { id: 'arrival', label: 'Anreise', icon: Plane },
  { id: 'transfer_arrival', label: 'Transfer In', icon: MapPin },
  { id: 'hotel', label: 'Hotel', icon: Home },
  { id: 'transfer_departure', label: 'Transfer Out', icon: MapPin },
  { id: 'departure', label: 'Abreise', icon: Plane },
  { id: 'other', label: 'Sonstiges', icon: Info }
];

// Map Konfiguration
const mapContainerStyleFull = { width: '100%', height: '500px', borderRadius: '24px' };
const defaultCenter = { lat: 50.1109, lng: 8.6821 }; // Frankfurt als Zentrum


export function DancerDashboard({ user }) {
  // Google Maps Loader
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: "AIzaSyBn85OBjmccBO40rjD4syxuRrJA9FQtgRE"
  });

  const [events, setEvents] = useState([]);
  const [myBookings, setMyBookings] = useState({});
  const [viewMode, setViewMode] = useState('map'); 
  const [activeTab, setActiveTab] = useState('search'); 
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // Modals / Selection States
  const [selectedEvent, setSelectedEvent] = useState(null); 
  const [dayEventsList, setDayEventsList] = useState(null); 
  const [expandedInModalId, setExpandedInModalId] = useState(null); 
  const [showTodayQuickAccess, setShowTodayQuickAccess] = useState(false); 
  
  // Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [filterGenre, setFilterGenre] = useState('Alle');
  const [filterCountry, setFilterCountry] = useState('Alle');
  const [filterCity, setFilterCity] = useState('Alle');
  const [rangeStart, setRangeStart] = useState(null);
  const [rangeEnd, setRangeEnd] = useState(null);
  const [pickerMonth, setPickerMonth] = useState(new Date());
  const [isUploading, setIsUploading] = useState(null);
  const [expandedEventId, setExpandedEventId] = useState(null);
  const [customItemInput, setCustomItemInput] = useState('');

  // --- DATA LOADING ---
  useEffect(() => {
    if (!user) return;
    const unsubEvents = onSnapshot(query(collection(db, "events")), (snapshot) => {
      setEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    const unsubBookings = onSnapshot(query(collection(db, "user_bookings"), where("userId", "==", user.uid)), (snapshot) => {
      const bookingsMap = {};
      snapshot.docs.forEach(doc => { bookingsMap[doc.data().eventId] = { docId: doc.id, ...doc.data() }; });
      setMyBookings(bookingsMap);
    });
    return () => { unsubEvents(); unsubBookings(); };
  }, [user]);

  // --- DYNAMISCHE FILTER ---
  const availableCountries = ['Alle', ...new Set(events.map(ev => ev.country).filter(Boolean))].sort();
  const availableCities = ['Alle', ...new Set(events.map(ev => ev.city).filter(Boolean))].sort();

  const handleRangeClick = (dateStr) => {
    if (!rangeStart || (rangeStart && rangeEnd)) { setRangeStart(dateStr); setRangeEnd(null); }
    else {
      if (dateStr === rangeStart) setRangeStart(null);
      else if (dateStr < rangeStart) { setRangeEnd(rangeStart); setRangeStart(dateStr); }
      else setRangeEnd(dateStr);
    }
  };

  const filteredEvents = events.filter(ev => {
    const mS = (ev.name || "").toLowerCase().includes(searchTerm.toLowerCase());
    const mG = filterGenre === 'Alle' || ev.genres === filterGenre;
    const mCo = filterCountry === 'Alle' || ev.country === filterCountry;
    const mCi = filterCity === 'Alle' || ev.city === filterCity;
    let mR = true;
    if (rangeStart && rangeEnd) mR = ev.startDate >= rangeStart && ev.startDate <= rangeEnd;
    else if (rangeStart) mR = ev.startDate === rangeStart;
    return mS && mG && mCo && mCi && mR;
  });

  // --- MAP GROUPING LOGIC ---
  const groupedMapEvents = useMemo(() => {
    const groups = {};
    filteredEvents.forEach(ev => {
      const lat = parseFloat(ev.lat);
      const lng = parseFloat(ev.lng);
      const key = (lat && lng) ? `${lat.toFixed(3)}_${lng.toFixed(3)}` : ev.city;
      if (!groups[key]) groups[key] = [];
      groups[key].push(ev);
    });
    return Object.values(groups);
  }, [filteredEvents]);

  const todayStr = new Date().toISOString().split('T')[0];
  const eventsToday = events.filter(ev => myBookings[ev.id] && todayStr >= ev.startDate && todayStr <= (ev.endDate || ev.startDate));
  const needsAttention = Object.values(myBookings).some(b => !b.items || !b.items['ticket']?.url);

  // --- ACTIONS ---
  const toggleBooking = async (eventId) => {
    if (myBookings[eventId]) { if (window.confirm("Vom Wallet entfernen?")) await deleteDoc(doc(db, "user_bookings", myBookings[eventId].docId)); }
    else { await setDoc(doc(collection(db, "user_bookings")), { userId: user.uid, eventId, items: { ticket: { url: null, fileName: null } }, createdAt: new Date().toISOString() }); }
  };

  const handleFileUpload = async (eventId, itemId, file) => {
    if (!file) return;
    setIsUploading(`${eventId}-${itemId}`);
    try {
      const storageRef = ref(storage, `dancer_docs/${user.uid}/${eventId}/${itemId}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);
      const updatedItems = { ...myBookings[eventId].items, [itemId]: { ...myBookings[eventId].items[itemId], url, fileName: file.name } };
      await updateDoc(doc(db, "user_bookings", myBookings[eventId].docId), { items: updatedItems });
    } catch (err) { console.error(err); }
    setIsUploading(null);
  };

  const removeFile = async (eventId, itemId) => {
    const items = { ...myBookings[eventId].items, [itemId]: { ...myBookings[eventId].items[itemId], url: null, fileName: null } };
    await updateDoc(doc(db, "user_bookings", myBookings[eventId].docId), { items });
  };

  const removeChecklistItem = async (eventId, itemId) => {
    if (itemId === 'ticket') return;
    const items = { ...myBookings[eventId].items };
    delete items[itemId];
    await updateDoc(doc(db, "user_bookings", myBookings[eventId].docId), { items });
  };

  const handleDayClick = (dayEvents) => {
    if (dayEvents.length === 0) return;
    setDayEventsList(dayEvents);
    setExpandedInModalId(dayEvents.length === 1 ? dayEvents[0].id : null); 
  };

  const handleAddCustomItem = async (eventId) => {
    if (!customItemInput.trim()) return;
    const booking = myBookings[eventId];
    const itemId = "custom_" + Date.now();
    const updatedItems = { ...booking.items, [itemId]: { url: null, fileName: null, label: customItemInput.trim() } };
    await updateDoc(doc(db, "user_bookings", booking.docId), { items: updatedItems });
    setCustomItemInput('');
  };

  const renderMiniPicker = () => {
    const days = []; const m = pickerMonth.getMonth(); const y = pickerMonth.getFullYear();
    const firstDay = new Date(y, m, 1).getDay(); const offset = firstDay === 0 ? 6 : firstDay - 1;
    const start = new Date(y, m, 1); start.setDate(start.getDate() - offset);
    for (let i = 0; i < 35; i++) {
      const temp = new Date(start); temp.setDate(start.getDate() + i);
      const dStr = temp.toISOString().split('T')[0];
      const isSelected = dStr === rangeStart || dStr === rangeEnd;
      const isInRange = rangeStart && rangeEnd && dStr > rangeStart && dStr < rangeEnd;
      days.push(<div key={dStr} onClick={() => handleRangeClick(dStr)} style={{...miniDayCell, background: isSelected ? '#007AFF' : (isInRange ? '#E5F1FF' : 'transparent'), color: isSelected ? '#fff' : (temp.getMonth() === m ? '#333' : '#ccc'), borderRadius: isSelected ? '50%' : '8px' }}>{temp.getDate()}</div>);
    }
    return days;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', position: 'relative', minHeight: '100vh', paddingBottom: '120px' }}>
      <style>{`
        @keyframes slideUp { from { transform: translateY(100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        .animate-slide-up { animation: slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .animate-fade-in { animation: fadeIn 0.3s ease-out forwards; }
      `}</style>
      
      {/* NAVIGATION */}
      <div style={navPanel}>
        <button onClick={() => setActiveTab('search')} style={activeTab === 'search' ? activeTabBtn : inactiveTabBtn}><Search size={18} /> Suche</button>
        <button onClick={() => setActiveTab('wallet')} style={activeTab === 'wallet' ? activeTabBtn : inactiveTabBtn}><Wallet size={18} /> Wallet {needsAttention && <AlertCircle size={14} color="#FF3B30" style={{marginLeft: '5px', fill: '#fff'}} />}</button>
      </div>

      {activeTab === 'search' ? (
        <>
          <div style={topNav}>
            <div style={viewSwitcher}>
              <button onClick={() => setViewMode('calendar')} style={viewMode === 'calendar' ? activeSwitch : idleSwitch}><Calendar size={18}/></button>
              <button onClick={() => setViewMode('list')} style={viewMode === 'list' ? activeSwitch : idleSwitch}><ListIcon size={18}/></button>
              <button onClick={() => setViewMode('map')} style={viewMode === 'map' ? activeSwitch : idleSwitch}><MapIcon size={18}/></button>
            </div>
            <div style={searchBar}><Search size={16} color="#888" /><input placeholder="Suche..." style={searchInput} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div>
          </div>
          
          <div style={filterScroll}>{['Alle', 'Kizomba', 'Urbankiz', 'Bachata', 'Salsa', 'Mixed'].map(g => (<button key={g} onClick={() => setFilterGenre(g)} style={g === filterGenre ? activeChip : inactiveChip}>{g}</button>))}</div>
          
          <div style={locationFilterRow}>
             <div style={filterDropdownWrapper}><Globe size={14} color="#888" /><select style={filterSelect} value={filterCountry} onChange={e => setFilterCountry(e.target.value)}><option value="Alle">Alle Länder</option>{availableCountries.filter(c => c !== 'Alle').map(c => <option key={c} value={c}>{c}</option>)}</select></div>
             <div style={filterDropdownWrapper}><MapPin size={14} color="#888" /><select style={filterSelect} value={filterCity} onChange={e => setFilterCity(e.target.value)}><option value="Alle">Alle Städte</option>{availableCities.filter(c => c !== 'Alle').map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>

          {(viewMode === 'list' || viewMode === 'map') && (
            <div style={miniPickerCard}>
              <div style={pickerHeader}><span style={{fontSize:'12px', fontWeight:'bold'}}>{pickerMonth.toLocaleString('de-DE', {month:'long', year:'numeric'})}</span><div style={{display:'flex', gap:'12px'}}><button style={pickerNavBtn} onClick={() => setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth()-1, 1))}><ChevronLeft size={16}/></button><button style={pickerNavBtn} onClick={() => setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth()+1, 1))}><ChevronRight size={16}/></button>{(rangeStart || rangeEnd) && <button style={{...pickerNavBtn, color:'#FF3B30'}} onClick={() => {setRangeStart(null); setRangeEnd(null);}}><RotateCcw size={16}/></button>}</div></div>
              <div style={pickerGrid}>{renderMiniPicker()}</div>
              {rangeStart && <div style={rangeInfo}>{rangeStart} {rangeEnd ? ` bis ${rangeEnd}` : '(Enddatum wählen...)'}</div>}
            </div>
          )}

          {viewMode === 'calendar' && (
            <div style={calendarCard}>
              <div style={calendarHeader}><button onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))} style={navBtn}><ChevronLeft /></button><h2 style={{fontSize: '16px'}}>{currentDate.toLocaleString('de-DE', { month: 'long', year: 'numeric' })}</h2><button onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))} style={navBtn}><ChevronRight /></button></div>
              <div style={calendarGrid}>{Array.from({length:42}).map((_, i) => { 
                const m = currentDate.getMonth(); const y = currentDate.getFullYear(); 
                const first = new Date(y, m, 1).getDay(); const offset = first === 0 ? 6 : first - 1;
                const start = new Date(y, m, 1); start.setDate(start.getDate() - offset + i);
                const dStr = start.toISOString().split('T')[0];
                const dayEvents = filteredEvents.filter(ev => dStr >= ev.startDate && dStr <= (ev.endDate || ev.startDate));
                return (<div key={dStr} style={{...dayCell, opacity: start.getMonth() === m ? 1 : 0.4}} onClick={() => dayEvents.length > 0 && handleDayClick(dayEvents)}><span style={dayNumber}>{start.getDate()}</span><div style={indicatorContainer}>{dayEvents.map((ev, idx) => <div key={idx} style={{...eventDot, backgroundColor: GENRE_COLORS[ev.genres] || GENRE_COLORS.Default, width: dayEvents.length > 1 ? '6px' : '85%'}} />)}</div></div>);
              })}</div>
            </div>
          )}

          {viewMode === 'list' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredEvents.map(ev => (<div key={ev.id} style={eventCard} onClick={() => setSelectedEvent(ev)}><b>{ev.name}</b><br/><small>{ev.city} {ev.country && `(${ev.country})`} | {ev.startDate}</small></div>))}
            </div>
          )}

          {/* --- MAP VIEW WITH CLUSTERING --- */}
          {viewMode === 'map' && (
            <div style={{ position: 'relative' }}>
              {isLoaded ? (
                <GoogleMap
                  mapContainerStyle={mapContainerStyleFull}
                  center={defaultCenter}
                  zoom={4}
                  options={{ disableDefaultUI: true, zoomControl: true }}
                >
                  <MarkerClusterer>
                    {(clusterer) =>
                      groupedMapEvents.map((group, idx) => {
                        const lat = parseFloat(group[0].lat);
                        const lng = parseFloat(group[0].lng);
                        if (!lat || !lng) return null;
                        return (
                          <Marker
                            key={idx}
                            position={{ lat, lng }}
                            clusterer={clusterer}
                            label={group.length > 1 ? { text: String(group.length), color: 'white', fontWeight: 'bold' } : null}
                            onClick={() => handleDayClick(group)}
                          />
                        );
                      })
                    }
                  </MarkerClusterer>
                </GoogleMap>
              ) : (
                <div style={mapPlaceholder}><Loader2 className="spin" /> Karte lädt...</div>
              )}
              <div style={mapHint}>Tippe auf einen Cluster oder Marker für Details.</div>
            </div>
          )}
        </>
      ) : (
        /* --- WALLET DESIGN --- */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {Object.keys(myBookings).length === 0 && <p style={emptyText}>Dein Wallet ist leer.</p>}
          {events.filter(ev => myBookings[ev.id]).map(ev => {
            const isExp = expandedEventId === ev.id;
            const genreColor = GENRE_COLORS[ev.genres] || GENRE_COLORS.Default;
            return (
              <div key={ev.id} style={walletPassCard}>
                <div onClick={() => setExpandedEventId(isExp ? null : ev.id)} style={{...passHeader, borderLeft: `6px solid ${genreColor}`}}>
                  <div style={{flex: 1}}>
                    <span style={{fontSize:'10px', color:'#888', fontWeight:'bold', textTransform:'uppercase'}}>{ev.genres}</span>
                    <h3 style={{margin:'2px 0', fontSize:'18px'}}>{ev.name}</h3>
                    <div style={{fontSize:'12px', color:'#666'}}>{ev.startDate} • {ev.city}</div>
                  </div>
                  <div style={statusIndicators}>
                    <Ticket size={18} color={getIconColor(myBookings[ev.id], 'ticket')} />
                    <Home size={18} color={getIconColor(myBookings[ev.id], 'hotel')} />
                    <Plane size={18} color={getIconColor(myBookings[ev.id], 'travel')} />
                  </div>
                  {isExp ? <ChevronUp size={20} color="#ccc" /> : <ChevronDown size={20} color="#ccc" />}
                </div>
                {isExp && (
                  <div className="animate-fade-in" style={passContent}>
                    <button onClick={() => setSelectedEvent(ev)} style={detailLinkBtn}>Event Programm anzeigen</button>
                    <div style={tileGrid}>
                      <WalletTile label="Event Ticket" icon={Ticket} fileData={myBookings[ev.id]?.items['ticket']} onUpload={(f) => handleFileUpload(ev.id, 'ticket', f)} onRemove={() => removeFile(ev.id, 'ticket')} loading={isUploading === `${ev.id}-ticket`} isMandatory />
                      {Object.entries(myBookings[ev.id]?.items || {}).filter(([k]) => k !== 'ticket').map(([k, item]) => {
                        const stdOpt = CHECKLIST_OPTIONS.find(o => o.id === k);
                        return (<WalletTile key={k} label={item.label || stdOpt?.label || k} icon={stdOpt?.icon || FileText} fileData={item} onUpload={(f) => handleFileUpload(ev.id, k, f)} onRemove={() => removeFile(ev.id, k)} onDeleteField={() => removeChecklistItem(ev.id, k)} loading={isUploading === `${ev.id}-${k}`} />);
                      })}
                    </div>
                    <div style={addItemContainer}>
                      <select onChange={(e) => { const items = {...myBookings[ev.id].items, [e.target.value]: {url:null, fileName:null}}; updateDoc(doc(db, "user_bookings", myBookings[ev.id].docId), { items }); e.target.value = ""; }} style={addSelect} value=""><option value="" disabled>Standard-Punkt wählen</option>{CHECKLIST_OPTIONS.filter(o => !myBookings[ev.id]?.items[o.id]).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                      <div style={{display:'flex', gap:'8px', marginTop:'10px'}}><input placeholder="Eigener Punkt" value={customItemInput} onChange={(e) => setCustomItemInput(e.target.value)} style={customInputStyle} /><button onClick={() => handleAddCustomItem(ev.id)} style={addIconBtn}><Plus size={20} /></button></div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* POP-UPS */}
      {showTodayQuickAccess && (
        <div id="quickOverlay" className="animate-fade-in" style={{...modalOverlay, alignItems: 'flex-end', paddingBottom: '100px'}} onClick={(e) => e.target.id === 'quickOverlay' && setShowTodayQuickAccess(false)}>
          <div className="animate-slide-up" style={{...modalContent, maxWidth:'450px', background:'#fdfcfd', border:'2px solid #AF52DE', borderRadius: '30px 30px 15px 15px'}}><header style={modalHeader}><button onClick={() => setShowTodayQuickAccess(false)} style={closeBtnTop}><X /></button><h2 style={{margin:0, fontSize:'18px', color:'#AF52DE'}}>Travel Center</h2></header><div style={{marginTop:'10px', display:'flex', flexDirection:'column', gap:'15px'}}>{eventsToday.map(ev => (<div key={ev.id} style={quickAccessCard}><h4 style={{margin:'0 0 10px 0', fontSize: '14px'}}>{ev.name}</h4><div style={quickDocsGrid}>{Object.entries(myBookings[ev.id].items).map(([key, data]) => data.url && (<a key={key} href={data.url} target="_blank" rel="noreferrer" style={quickDocLink}><FileText size={18} /><span>{data.label || CHECKLIST_OPTIONS.find(o => o.id === key)?.label || 'Ticket'}</span></a>))}</div></div>))}</div></div>
        </div>
      )}
      
      {dayEventsList && (
        <div id="dayListOverlay" className="animate-fade-in" style={modalOverlay} onClick={(e) => e.target.id === 'dayListOverlay' && setDayEventsList(null)}><div className="animate-slide-up" style={{...modalContent, maxWidth: '450px', zIndex: 2000}}><header style={modalHeader}><button onClick={() => setDayEventsList(null)} style={closeBtnTop}><X /></button><h2 style={{margin:0, fontSize:'20px'}}>Events Auswahl</h2></header><div style={{display:'flex', flexDirection:'column', gap:'12px', marginTop:'15px'}}>{dayEventsList.map(ev => (<div key={ev.id} style={dayListItem}><div onClick={() => setExpandedInModalId(expandedInModalId === ev.id ? null : ev.id)} style={dayListItemHeader}><div style={{display:'flex', alignItems:'center', gap:'10px'}}><div style={{width:'4px', height:'30px', borderRadius:'2px', backgroundColor: GENRE_COLORS[ev.genres]}} /><span style={{fontWeight:'bold', fontSize:'14px'}}>{ev.name}</span></div>{expandedInModalId === ev.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</div>{expandedInModalId === ev.id && (<div style={dayListItemContent}><p style={{fontSize:'13px', color:'#666', margin:'0 0 10px 0'}}>{ev.city}</p><div style={{display:'flex', gap:'10px'}}><button onClick={() => {setSelectedEvent(ev); setDayEventsList(null);}} style={smallActionBtn}>Details</button><button onClick={() => toggleBooking(ev.id)} style={myBookings[ev.id] ? smallBookedBtn : smallBookBtn}>{myBookings[ev.id] ? '✓ Wallet' : '+ Wallet'}</button></div></div>)}</div>))}</div></div></div>
      )}
      
      {selectedEvent && (
        <div id="detailOverlay" className="animate-fade-in" style={{...modalOverlay, zIndex: 2100}} onClick={(e) => e.target.id === 'detailOverlay' && setSelectedEvent(null)}>
          <div className="animate-slide-up" style={{...modalContent, maxWidth: '500px', maxHeight: '85vh', overflowY: 'auto'}}>
            <header style={modalHeader}>
              <button onClick={() => setSelectedEvent(null)} style={closeBtnTop}><X /></button>
              <h2 style={{margin:0, fontSize:'22px'}}>{selectedEvent.name}</h2>
              <button onClick={() => toggleBooking(selectedEvent.id)} style={myBookings[selectedEvent.id] ? smallBookedBtn : smallBookBtn}>
                {myBookings[selectedEvent.id] ? '✓ Wallet' : '+ Wallet'}
              </button>
            </header>
            <div style={{marginTop: '20px', display:'flex', flexDirection:'column', gap: '20px'}}>
              <DetailRow icon={MapPin} label="Ort" text={`${selectedEvent.venueName || ''}, ${selectedEvent.address || ''}, ${selectedEvent.city || ''}`} />
              <DetailRow icon={CalIcon} label="Datum" text={`${selectedEvent.startDate} ${selectedEvent.endDate ? `bis ${selectedEvent.endDate}` : ''}`} />
              {selectedEvent.artists && <DetailSection title="Artists" icon={Users} text={selectedEvent.artists} />}
              {selectedEvent.bookingLink && <a href={selectedEvent.bookingLink} target="_blank" rel="noreferrer" style={buyBtn}><Ticket /> Tickets buchen</a>}
            </div>
          </div>
        </div>
      )}

      {/* HEUTE INDIKATOR */}
      {eventsToday.length > 0 && activeTab === 'search' && (
        <div style={todayBubble} onClick={() => setShowTodayQuickAccess(true)}><Sparkles size={16} color="#FFD700" fill="#FFD700" /><span style={{fontWeight:'bold', fontSize:'13px'}}>Event heute!</span><div style={todayEventBadge}>{eventsToday.length}</div></div>
      )}
    </div>
  );
}

// --- SUB-KOMPONENTEN ---
const WalletTile = ({ label, icon: Icon, fileData, onUpload, onRemove, onDeleteField, loading, isMandatory }) => (
  <div style={tileStyle}>
    <div style={tileHeader}><Icon size={20} color={fileData?.url ? '#34C759' : '#8E8E93'} />{fileData?.url ? <CheckCircle2 size={14} color="#34C759" /> : <Circle size={14} color="#C7C7CC" />}</div>
    <span style={tileLabel}>{label}</span>
    <div style={tileActions}>
      {fileData?.url ? (<><a href={fileData.url} target="_blank" rel="noreferrer" style={tileActionBtn}><FileText size={16} color="#007AFF" /></a><button onClick={onRemove} style={tileActionBtn}><Trash2 size={16} color="#FF3B30" /></button></>) : (<label style={tileActionBtn}>{loading ? <Loader2 size={16} className="spin" /> : <Upload size={16} color="#007AFF" />}<input type="file" style={{display:'none'}} onChange={(e) => onUpload(e.target.files[0])} disabled={loading} /></label>)}
      {!isMandatory && <button onClick={onDeleteField} style={tileActionBtn}><X size={16} color="#999" /></button>}
    </div>
  </div>
);

const DetailRow = ({ icon: Icon, label, text }) => (
  <div style={{display:'flex', gap: '12px'}}><Icon size={18} color="#888" /><div><small style={{display:'block', color:'#888', fontWeight:'bold', textTransform:'uppercase', fontSize:'10px'}}>{label}</small><div style={{fontSize:'14px', whiteSpace:'pre-wrap'}}>{text}</div></div></div>
);

const DetailSection = ({ title, icon: Icon, text }) => (
  <div style={{display:'flex', gap: '12px'}}><Icon size={18} color="#888" /><div><small style={{display:'block', color:'#888', fontWeight:'bold', textTransform:'uppercase', fontSize:'10px'}}>{title}</small><div style={{fontSize:'14px', whiteSpace:'pre-wrap', color: '#333'}}>{text}</div></div></div>
);

// --- STYLES ---
const navPanel = { display: 'flex', background: '#fff', padding: '4px', borderRadius: '15px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)' };
const activeTabBtn = { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: '#000', color: '#fff', border: 'none', padding: '12px', borderRadius: '12px', fontWeight: 'bold' };
const inactiveTabBtn = { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'transparent', color: '#8E8E93', border: 'none', padding: '12px' };
const walletPassCard = { background: '#fff', borderRadius: '24px', overflow: 'hidden', boxShadow: '0 8px 30px rgba(0,0,0,0.1)', marginBottom: '15px' };
const passHeader = { padding: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', background: 'linear-gradient(to right, #ffffff, #f9f9f9)' };
const passContent = { padding: '0 20px 20px 20px', background: '#fff' };
const tileGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '15px' };
const tileStyle = { background: '#f2f2f7', padding: '15px', borderRadius: '20px', display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '120px', justifyContent: 'space-between' };
const tileHeader = { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' };
const tileLabel = { fontSize: '13px', fontWeight: 'bold', color: '#333', lineHeight: '1.2' };
const tileActions = { display: 'flex', gap: '8px', borderTop: '1px solid #e5e5ea', paddingTop: '8px' };
const tileActionBtn = { background: '#fff', border: 'none', borderRadius: '10px', flex: 1, height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 5px rgba(0,0,0,0.05)' };
const addItemContainer = { marginTop: '20px', padding: '15px', background: '#f9f9f9', borderRadius: '20px' };
const addSelect = { width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid #ddd', background: '#fff', fontSize: '14px' };
const customInputStyle = { flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid #ddd', fontSize: '14px' };
const addIconBtn = { background: '#000', color: '#fff', border: 'none', borderRadius: '12px', width: '48px', height: '48px', display: 'flex', alignItems: 'center', justifyContent: 'center' };
const todayBubble = { position: 'fixed', bottom: '30px', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '10px', background: '#000', color: '#fff', padding: '12px 25px', borderRadius: '30px', cursor: 'pointer', zIndex: 900, boxShadow: '0 10px 25px rgba(0,0,0,0.3)', animation: 'bounce 2s infinite' };
const todayEventBadge = { background: '#AF52DE', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', marginLeft: '5px' };
const quickAccessCard = { background: '#fff', padding: '15px', borderRadius: '15px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' };
const quickDocsGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '10px' };
const quickDocLink = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', padding: '10px', background: '#f2f2f7', borderRadius: '12px', textDecoration: 'none', color: '#007AFF' };
const detailLinkBtn = { width:'100%', padding:'12px', background:'#f2f2f7', border:'none', borderRadius:'12px', fontSize:'13px', color:'#007AFF', margin:'10px 0', fontWeight:'bold' };
const topNav = { display: 'flex', gap: '10px', alignItems: 'center' };
const viewSwitcher = { display: 'flex', background: '#E5E5EA', padding: '4px', borderRadius: '12px' };
const activeSwitch = { background: '#fff', border: 'none', padding: '8px 12px', borderRadius: '10px', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' };
const idleSwitch = { background: 'transparent', border: 'none', padding: '8px 12px', color: '#666' };
const searchBar = { flex: 1, display: 'flex', alignItems: 'center', gap: '8px', background: '#fff', padding: '10px 15px', borderRadius: '12px', border: '1px solid #ddd' };
const searchInput = { border: 'none', outline: 'none', width: '100%', fontSize: '14px' };
const filterScroll = { display:'flex', gap:'8px', overflowX:'auto', paddingBottom:'8px' };
const activeChip = { background:'#007AFF', color:'#fff', border:'none', padding:'8px 16px', borderRadius:'15px', fontWeight:'bold', whiteSpace:'nowrap', fontSize:'13px' };
const inactiveChip = { background:'#fff', color:'#666', border:'none', padding:'8px 16px', borderRadius:'15px', whiteSpace:'nowrap', fontSize:'13px', boxShadow:'0 2px 5px rgba(0,0,0,0.05)' };
const calendarCard = { background: '#fff', borderRadius: '24px', padding: '20px', boxShadow: '0 4px 20px rgba(0,0,0,0.06)' };
const calendarHeader = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' };
const navBtn = { background: '#F2F2F7', border: 'none', padding: '10px', borderRadius: '50%' };
const calendarGrid = { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' };
const dayCell = { height: '50px', background: '#F9F9FB', borderRadius: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', position: 'relative' };
const dayNumber = { fontSize: '13px', fontWeight: '600' };
const indicatorContainer = { display: 'flex', gap: '2px', position: 'absolute', bottom: '6px', width: '100%', justifyContent: 'center' };
const eventDot = { height: '3px', borderRadius: '2px' };
const eventCard = { background: '#fff', padding: '15px', borderRadius: '20px', border: '1px solid #eee', cursor: 'pointer' };
const modalOverlay = { position:'fixed', top:0, left:0, right:0, bottom:0, background:'rgba(0,0,0,0.7)', display:'flex', justifyContent:'center', alignItems:'center', zIndex:2000, padding:'20px' };
const modalContent = { background:'#fff', padding:'25px', borderRadius:'25px', width:'100%', maxWidth:'450px', position:'relative' };
const closeBtnTop = { position:'absolute', top:'15px', right:'15px', background:'#F2F2F7', border:'none', padding:'8px', borderRadius:'50%' };
const modalHeader = { marginBottom:'15px', borderBottom:'1px solid #eee', paddingBottom:'10px' };
const buyBtn = { background:'#000', color:'#fff', padding:'15px', borderRadius:'15px', textAlign:'center', textDecoration:'none', fontWeight:'bold', display:'flex', alignItems:'center', justifyContent:'center', gap:'10px', marginTop:'10px' };
const dayListItem = { border: '1px solid #f2f2f7', borderRadius: '15px', overflow: 'hidden', marginBottom: '10px' };
const dayListItemHeader = { padding: '12px 15px', background: '#F9F9FB', display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
const dayListItemContent = { padding: '15px', borderTop: '1px solid #f2f2f7' };
const smallActionBtn = { background: '#f2f2f7', color: '#007AFF', border: 'none', padding: '8px 15px', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold' };
const smallBookBtn = { background: '#E5F1FF', color: '#007AFF', border: 'none', padding: '8px 15px', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold' };
const smallBookedBtn = { background: '#34C759', color: '#fff', border: 'none', padding: '8px 15px', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold' };
const locationFilterRow = { display: 'flex', gap: '10px', marginBottom: '10px' };
const filterDropdownWrapper = { flex: 1, display: 'flex', alignItems: 'center', gap: '8px', background: '#fff', padding: '10px 12px', borderRadius: '12px', border: '1px solid #eee' };
const filterSelect = { border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '13px' };
const miniPickerCard = { background: '#fff', padding: '15px', borderRadius: '20px', border: '1px solid #eee', marginBottom: '15px' };
const pickerHeader = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' };
const pickerNavBtn = { background: 'none', border: 'none', color: '#007AFF' };
const pickerGrid = { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' };
const miniDayCell = { height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px' };
const rangeInfo = { marginTop: '10px', fontSize: '10px', color: '#007AFF', textAlign: 'center', fontWeight: 'bold', background: '#F2F2F7', padding: '5px', borderRadius: '8px' };
const statusIndicators = { display: 'flex', gap: '8px', marginRight: '10px' };
const mapPlaceholder = { height: '400px', width: '100%', background: '#eee', borderRadius: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' };
const mapHint = { marginTop: '10px', fontSize: '11px', color: '#888', textAlign: 'center' };
const emptyText = { textAlign: 'center', color: '#888', marginTop: '50px' };