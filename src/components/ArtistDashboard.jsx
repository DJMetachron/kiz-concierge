import React, { useState, useEffect } from 'react';
import { db } from '../services/firebase';
import { collection, query, where, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { MessageSquare, Check, X, Euro, Plane, Send } from 'lucide-react';

export function ArtistDashboard({ user }) {
  const [requests, setRequests] = useState([]);
  const [negotiatingId, setNegotiatingId] = useState(null);
  const [newPrice, setNewPrice] = useState('');

  useEffect(() => {
    const q = query(collection(db, "bookings_artists"), where("artistId", "==", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsubscribe();
  }, [user.uid]);

  const updateStatus = async (id, newStatus, extraData = {}) => {
    await updateDoc(doc(db, "bookings_artists", id), { 
      status: newStatus,
      ...extraData 
    });
    setNegotiatingId(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <h2 style={{ fontSize: '18px', color: '#666' }}>Posteingang: Buchungsanfragen</h2>
      
      {requests.length === 0 && <p style={{ color: '#888' }}>Noch keine neuen Anfragen.</p>}

      {requests.map(req => (
        <div key={req.id} style={bookingCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>{req.eventName}</h3>
            <span style={statusBadge(req.status)}>{req.status.toUpperCase()}</span>
          </div>
          
          <div style={infoRow}>
            <Euro size={14} /> 
            <b>Gage: {req.price} €</b> 
            {req.status === 'negotiating' && <span style={{color: '#FF9500', marginLeft: '10px'}}>(Wartet auf Organizer)</span>}
          </div>
          
          <p style={{ fontSize: '14px', color: '#444', fontStyle: 'italic' }}>"{req.message}"</p>

          <div style={actionRow}>
            {req.status === 'pending' && negotiatingId !== req.id && (
              <>
                <button onClick={() => updateStatus(req.id, 'confirmed')} style={confirmBtn}><Check size={16}/> Bestätigen</button>
                <button onClick={() => {setNegotiatingId(req.id); setNewPrice(req.price)}} style={negotiateBtn}><MessageSquare size={16}/> Verhandeln</button>
                <button onClick={() => updateStatus(req.id, 'declined')} style={declineBtn}><X size={16}/> Ablehnen</button>
              </>
            )}

            {negotiatingId === req.id && (
              <div style={negotiationBox}>
                <input 
                  type="number" 
                  value={newPrice} 
                  onChange={e => setNewPrice(e.target.value)} 
                  style={priceInput}
                />
                <button onClick={() => updateStatus(req.id, 'negotiating', { price: newPrice })} style={sendOfferBtn}>
                  <Send size={14} /> Gegenangebot senden
                </button>
                <button onClick={() => setNegotiatingId(null)} style={{background: 'none', border: 'none', color: '#888'}}>Abbrechen</button>
              </div>
            )}

            {req.status === 'confirmed' && (
               <div style={{color: '#34C759', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '10px'}}>
                 <Check /> Gebucht! 
                 {req.travelUrl && <a href={req.travelUrl} target="_blank" style={travelLink}><Plane size={16}/> Travel Docs</a>}
               </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// --- Styles (Ergänzungen) ---
const bookingCard = { background: '#fff', padding: '15px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' };
const infoRow = { display: 'flex', alignItems: 'center', gap: '8px', margin: '10px 0', fontSize: '14px', color: '#007AFF' };
const actionRow = { display: 'flex', gap: '10px', marginTop: '15px', borderTop: '1px solid #eee', paddingTop: '15px' };
const confirmBtn = { backgroundColor: '#34C759', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' };
const negotiateBtn = { backgroundColor: '#FF9500', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' };
const declineBtn = { backgroundColor: '#FF3B30', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' };
const negotiationBox = { display: 'flex', alignItems: 'center', gap: '10px', width: '100%' };
const priceInput = { padding: '8px', borderRadius: '8px', border: '1px solid #ccc', width: '80px' };
const sendOfferBtn = { backgroundColor: '#000', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' };
const travelLink = { display: 'flex', alignItems: 'center', gap: '8px', color: '#007AFF', textDecoration: 'none', fontWeight: 'bold', marginLeft: '10px' };
const statusBadge = (s) => ({ fontSize: '10px', padding: '4px 8px', borderRadius: '6px', backgroundColor: s === 'confirmed' ? '#E2FBE7' : s === 'negotiating' ? '#FFF3E0' : '#F2F2F7', color: s === 'confirmed' ? '#1B5E20' : s === 'negotiating' ? '#E65100' : '#666', fontWeight: 'bold' });